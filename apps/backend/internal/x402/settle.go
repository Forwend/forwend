package x402

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math/big"
	"strconv"
	"strings"
	"time"

	"github.com/ethereum/go-ethereum"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/ethereum/go-ethereum/ethclient"
	"github.com/jackc/pgx/v5"
)

// Settle asks the facilitator, once, to send a verified payment's transfer. The payment is marked settling first, so
// a second settle or a release never runs beside it, and the facilitator is called outside any transaction. When its
// answer is pending or lost, the payment stays settling, and a later settle reads the outcome from the chain.
func (s *Service) Settle(ctx context.Context, c Caller, id string) (Payment, error) {
	if s.facilitator == nil {
		return Payment{}, fmt.Errorf("%w: this server has no X402_FACILITATOR_URL", ErrUnavailable)
	}
	// A settle that started is finished and recorded even when the merchant's request goes away: the money may move.
	ctx = context.WithoutCancel(ctx)
	p, err := s.get(ctx, s.pool, c, id)
	if err != nil || p.Status == Settled || p.Status == Failed {
		return p, err
	}
	if p.Status == Settling {
		resolveCtx, cancel := context.WithTimeout(ctx, SettleTimeout)
		defer cancel()
		return s.resolve(resolveCtx, c, p)
	}
	var payload json.RawMessage
	var r Requirements
	err = s.pool.QueryRow(ctx, `UPDATE x402_payments SET status = 'settling' WHERE id = $1 AND status = 'verified'
		RETURNING payload, requirements`, p.ID).Scan(&payload, &r)
	if errors.Is(err, pgx.ErrNoRows) { // another settle or a release came first
		return s.get(ctx, s.pool, c, id)
	}
	if err != nil {
		return Payment{}, fmt.Errorf("start agent payment settle: %w", err)
	}
	call, cancel := context.WithTimeout(ctx, SettleTimeout)
	answer, err := s.facilitator.settle(call, payload, r)
	cancel()
	if err != nil {
		return Payment{}, err
	}
	tx := cleanTxHash(answer.Transaction)
	switch {
	case answer.Success:
		return s.finish(ctx, c, p, Settled, tx, "")
	case answer.ErrorReason == "settlement_pending":
		return s.finish(ctx, c, p, Settling, tx, "")
	default:
		return s.finish(ctx, c, p, Failed, tx, answer.ErrorReason)
	}
}

var (
	authorizationState    = crypto.Keccak256([]byte("authorizationState(address,bytes32)"))[:4]
	authorizationUsed     = crypto.Keccak256Hash([]byte("AuthorizationUsed(address,bytes32)"))
	authorizationCanceled = crypto.Keccak256Hash([]byte("AuthorizationCanceled(address,bytes32)"))
	transferEvent         = crypto.Keccak256Hash([]byte("Transfer(address,address,uint256)"))
)

func cleanTxHash(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	if len(s) != 66 || !strings.HasPrefix(s, "0x") || strings.Trim(s[2:], "0123456789abcdef") != "" {
		return ""
	}
	return s
}

// resolve reads from the chain what became of a settling payment, all at one head. It is settled only by a
// transaction that moved its amount from the payer to payTo, failed once its nonce went elsewhere (a cancel or another
// transfer) or its authorization expired unused, and stays settling while none of that shows.
func (s *Service) resolve(ctx context.Context, c Caller, p Payment) (Payment, error) {
	if s.chains == nil {
		return p, nil
	}
	client, err := s.chains(p.ChainID)
	if err != nil {
		slog.Warn("x402 settle: no chain client", "chain", p.ChainID, "err", err)
		return p, nil
	}
	var payload Payload
	if err := s.pool.QueryRow(ctx, "SELECT payload FROM x402_payments WHERE id = $1", p.ID).Scan(&payload); err != nil {
		return Payment{}, fmt.Errorf("read agent payment: %w", err)
	}
	a := payload.Payload.Authorization
	head, err := client.HeaderByNumber(ctx, nil)
	if err != nil {
		slog.Warn("x402 settle: no chain head", "chain", p.ChainID, "err", err)
		return p, nil
	}
	if p.TxHash != "" {
		if paid, err := pays(ctx, client, p, a, common.HexToHash(p.TxHash)); err == nil && paid {
			return s.finish(ctx, c, p, Settled, p.TxHash, "")
		}
	}
	data := append(append(append([]byte{}, authorizationState...),
		common.LeftPadBytes(common.HexToAddress(a.From).Bytes(), 32)...), common.HexToHash(a.Nonce).Bytes()...)
	token := common.HexToAddress(p.Token)
	used, err := client.CallContract(ctx, ethereum.CallMsg{To: &token, Data: data}, head.Number)
	if err != nil || len(used) != 32 {
		slog.Warn("x402 settle: authorizationState unreadable", "chain", p.ChainID, "err", err)
		return p, nil
	}
	if used[31] != 1 {
		before, _ := strconv.ParseUint(a.ValidBefore, 10, 64)
		// transferWithAuthorization needs block.timestamp < validBefore, and later blocks only get later.
		if head.Time >= before {
			return s.finish(ctx, c, p, Failed, "", "authorization_expired")
		}
		return p, nil
	}
	tx, canceled, err := usedIn(ctx, client, p, a, head)
	if err != nil || (!canceled && tx == (common.Hash{})) {
		slog.Warn("x402 settle: the nonce's use not found", "chain", p.ChainID, "err", err)
		return p, nil
	}
	if canceled {
		return s.finish(ctx, c, p, Failed, "", "authorization_canceled")
	}
	paid, err := pays(ctx, client, p, a, tx)
	if err != nil {
		return p, nil
	}
	if !paid {
		return s.finish(ctx, c, p, Failed, "", "authorization_used_elsewhere")
	}
	return s.finish(ctx, c, p, Settled, strings.ToLower(tx.Hex()), "")
}

// pays is whether transaction tx spent this payment's nonce on its amount to payTo. A transfer counts only as the
// token's next log after the nonce's AuthorizationUsed, as USDC and OpenZeppelin's ERC3009 emit them, so one transfer
// can't settle two payments.
func pays(ctx context.Context, client *ethclient.Client, p Payment, a Authorization, tx common.Hash) (bool, error) {
	r, err := client.TransactionReceipt(ctx, tx)
	if err != nil {
		return false, err
	}
	if r.Status != types.ReceiptStatusSuccessful {
		return false, nil
	}
	token, payer := common.HexToAddress(p.Token), common.BytesToHash(common.HexToAddress(a.From).Bytes())
	for i, l := range r.Logs {
		if l.Address != token || len(l.Topics) != 3 || l.Topics[0] != authorizationUsed || l.Topics[1] != payer ||
			l.Topics[2] != common.HexToHash(a.Nonce) {
			continue
		}
		for _, next := range r.Logs[i+1:] {
			if next.Address == token {
				return len(next.Topics) == 3 && next.Topics[0] == transferEvent && next.Topics[1] == payer &&
					next.Topics[2] == common.BytesToHash(common.HexToAddress(p.PayTo).Bytes()) &&
					new(big.Int).SetBytes(next.Data).Cmp(p.Amount) == 0, nil
			}
		}
		return false, nil
	}
	return false, nil
}

// usedIn is the transaction whose AuthorizationUsed or AuthorizationCanceled log spent the nonce. The use lies
// between the payment's verify, less a clock margin, and validBefore (or head for a cancel), so only those blocks are searched.
func usedIn(ctx context.Context, client *ethclient.Client, p Payment, a Authorization,
	head *types.Header) (common.Hash, bool, error) {
	from, err := blockAt(ctx, client, head, uint64(p.CreatedAt.Add(-2*time.Minute).Unix()))
	if err != nil {
		return common.Hash{}, false, err
	}
	before, _ := strconv.ParseUint(a.ValidBefore, 10, 64)
	to, err := blockAt(ctx, client, head, before)
	if err != nil {
		return common.Hash{}, false, err
	}
	// cancelAuthorization can run after validBefore too, so include up to head when searching cancels.
	top := head.Number.Uint64()
	if to > top {
		to = top
	}
	logs, err := client.FilterLogs(ctx, ethereum.FilterQuery{FromBlock: new(big.Int).SetUint64(from),
		ToBlock: new(big.Int).SetUint64(top), Addresses: []common.Address{common.HexToAddress(p.Token)},
		Topics: [][]common.Hash{{authorizationUsed, authorizationCanceled},
			{common.BytesToHash(common.HexToAddress(a.From).Bytes())},
			{common.HexToHash(a.Nonce)}}})
	if err != nil || len(logs) == 0 {
		return common.Hash{}, false, err
	}
	for _, l := range logs {
		if len(l.Topics) > 0 && l.Topics[0] == authorizationUsed && l.BlockNumber <= to {
			return l.TxHash, false, nil
		}
	}
	for _, l := range logs {
		if len(l.Topics) > 0 && l.Topics[0] == authorizationCanceled {
			return l.TxHash, true, nil
		}
	}
	return common.Hash{}, false, nil
}

// blockAt is the first block at or below head whose time is at least t, or head's number + 1 when none is. It steps
// back from head in doubling strides until a block is older than t, then bisects: t is minutes old, so few reads.
func blockAt(ctx context.Context, client *ethclient.Client, head *types.Header, t uint64) (uint64, error) {
	top := head.Number.Uint64()
	if head.Time < t {
		return top + 1, nil
	}
	timeOf := func(n uint64) (uint64, error) {
		h, err := client.HeaderByNumber(ctx, new(big.Int).SetUint64(n))
		if err != nil {
			return 0, err
		}
		return h.Time, nil
	}
	// time(hi) >= t throughout; lo is a block older than t once found.
	hi, lo, older := top, uint64(0), false
	for step := uint64(1); step <= top; step *= 2 {
		at, err := timeOf(top - step)
		if err != nil {
			return 0, err
		}
		if at < t {
			lo, older = top-step, true
			break
		}
		hi = top - step
	}
	if !older {
		at, err := timeOf(0)
		if err != nil {
			return 0, err
		}
		if at >= t {
			return 0, nil
		}
	}
	for hi-lo > 1 {
		mid := lo + (hi-lo)/2
		at, err := timeOf(mid)
		if err != nil {
			return 0, err
		}
		if at >= t {
			hi = mid
		} else {
			lo = mid
		}
	}
	return hi, nil
}

func (s *Service) finish(ctx context.Context, c Caller, p Payment, status, tx, failure string) (Payment, error) {
	var txHash, failText string
	var settledAt *time.Time
	err := s.pool.QueryRow(ctx, `UPDATE x402_payments SET status = $2, tx_hash = nullif(lower($3), ''),
		failure = nullif(left($4, 200), ''), settled_at = CASE WHEN $2 = 'settled' THEN now() END
		WHERE id = $1 AND status = 'settling'
		RETURNING coalesce(tx_hash, ''), coalesce(failure, ''), settled_at`,
		p.ID, status, tx, failure).Scan(&txHash, &failText, &settledAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return s.get(ctx, s.pool, c, p.ID)
	}
	if err != nil {
		return Payment{}, fmt.Errorf("record agent payment settle: %w", err)
	}
	p.Status, p.TxHash, p.Failure, p.SettledAt = status, txHash, failText, settledAt
	return p, nil
}
