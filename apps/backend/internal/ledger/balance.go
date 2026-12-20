package ledger

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math/big"
	"reflect"
	"runtime"
	"sync"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/ethereum/go-ethereum/ethclient"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/jackc/pgx/v5"
)

const (
	BalanceTimeout       = 10 * time.Second
	balancePrefetchChunk = 100
)

type roundSnapshotKey struct{}
type roundPrefetchKey struct{}

type roundSnapshot struct {
	chainID  uint64
	head     chain.Block
	balances map[chain.BalanceCall]*big.Int
}

type roundPrefetch struct {
	calls    []chain.BalanceCall
	snapshot *roundSnapshot
}

// BalanceOf reads from an RPC other than the watcher's, at the head the watcher recorded, so one bad provider can't
// mark paid.
type BalanceOf func(ctx context.Context, chainID uint64, token, holder string) (balance *big.Int, block uint64, err error)

type balanceRouter struct {
	db      rowQuerier
	clients map[uint64]*ethclient.Client
}

// BalanceFrom reads with one client per chain: give it RPCs other than the watcher's.
func BalanceFrom(db rowQuerier, clients map[uint64]*ethclient.Client) BalanceOf {
	// Every RPC in the chain list serves eth_call at a canonical block hash.
	return (&balanceRouter{db: db, clients: clients}).read
}

func (b *balanceRouter) read(ctx context.Context, chainID uint64, token, holder string) (*big.Int, uint64, error) {
	client, ok := b.clients[chainID]
	if !ok {
		if _, prefetch := ctx.Value(roundPrefetchKey{}).(*roundPrefetch); prefetch {
			return nil, 0, nil
		}
		return nil, 0, fmt.Errorf("no balance RPC for chain %d", chainID)
	}
	if req, ok := ctx.Value(roundPrefetchKey{}).(*roundPrefetch); ok {
		req.snapshot = prefetchAtHead(ctx, chainID, client, req.calls, func(ctx context.Context, id uint64) (chain.Block, error) {
			return Head(ctx, b.db, id)
		})
		return nil, 0, nil
	}
	if val, block, ok := prefetchedBalance(ctx, chainID, token, holder); ok {
		return val, block, nil
	}
	head, err := Head(ctx, b.db, chainID)
	if err != nil {
		return nil, 0, err
	}
	value, err := chain.TokenBalanceAtHash(ctx, client, chainID, token, holder, head.Hash)
	return value, head.Number, err
}

type balanceSnapshot struct {
	db     rowQuerier
	client *ethclient.Client
	mu     sync.Mutex
	block  *chain.Block
}

// BalanceSnapshot shares one recorded head per ledger round; a failed head read is never kept.
func BalanceSnapshot(db rowQuerier, client *ethclient.Client) BalanceOf {
	return (&balanceSnapshot{db: db, client: client}).read
}

func (b *balanceSnapshot) head(ctx context.Context, chainID uint64) (chain.Block, error) {
	b.mu.Lock()
	if b.block != nil {
		head := *b.block
		b.mu.Unlock()
		return head, nil
	}
	b.mu.Unlock()
	head, err := Head(ctx, b.db, chainID)
	if err != nil {
		return chain.Block{}, err
	}
	b.mu.Lock()
	if b.block == nil {
		b.block = &head
	}
	head = *b.block
	b.mu.Unlock()
	return head, nil
}

func (b *balanceSnapshot) read(ctx context.Context, chainID uint64, token, holder string) (*big.Int, uint64, error) {
	if req, ok := ctx.Value(roundPrefetchKey{}).(*roundPrefetch); ok {
		req.snapshot = prefetchAtHead(ctx, chainID, b.client, req.calls, b.head)
		return nil, 0, nil
	}
	if val, block, ok := prefetchedBalance(ctx, chainID, token, holder); ok {
		return val, block, nil
	}
	head, err := b.head(ctx, chainID)
	if err != nil {
		return nil, 0, err
	}
	value, err := chain.TokenBalanceAtHash(ctx, b.client, chainID, token, holder, head.Hash)
	return value, head.Number, err
}

func prefetchedBalance(ctx context.Context, chainID uint64, token, holder string) (*big.Int, uint64, bool) {
	snap, ok := ctx.Value(roundSnapshotKey{}).(*roundSnapshot)
	if !ok || snap.chainID != chainID {
		return nil, 0, false
	}
	val, hit := snap.balances[chain.BalanceCall{Token: token, Holder: holder}]
	if !hit {
		return nil, 0, false
	}
	return new(big.Int).Set(val), snap.head.Number, true
}

func isBalanceMethod(fn, sample BalanceOf) bool {
	if fn == nil {
		return false
	}
	a := runtime.FuncForPC(reflect.ValueOf(fn).Pointer())
	b := runtime.FuncForPC(reflect.ValueOf(sample).Pointer())
	return a != nil && b != nil && a.Entry() == b.Entry()
}

func isPrefetchable(fn BalanceOf) bool {
	return isBalanceMethod(fn, (*balanceSnapshot)(nil).read) || isBalanceMethod(fn, (*balanceRouter)(nil).read)
}

func (s *Service) prefetchRound(ctx context.Context, chainID uint64, calls []chain.BalanceCall) context.Context {
	if !isPrefetchable(s.balance) {
		return ctx
	}
	req := &roundPrefetch{calls: calls}
	_, _, _ = s.balance(context.WithValue(ctx, roundPrefetchKey{}, req), chainID, "", "")
	if req.snapshot == nil {
		return ctx
	}
	return context.WithValue(ctx, roundSnapshotKey{}, req.snapshot)
}

func prefetchAtHead(ctx context.Context, chainID uint64, client *ethclient.Client, calls []chain.BalanceCall,
	readHead func(context.Context, uint64) (chain.Block, error)) *roundSnapshot {
	headCtx, cancel := context.WithTimeout(ctx, BalanceTimeout)
	head, err := readHead(headCtx, chainID)
	cancel()
	if err != nil {
		return nil
	}
	snap := &roundSnapshot{
		chainID:  chainID,
		head:     head,
		balances: make(map[chain.BalanceCall]*big.Int, len(calls)),
	}
	if len(calls) == 0 {
		return snap
	}
	seen := make(map[chain.BalanceCall]struct{}, len(calls))
	unique := make([]chain.BalanceCall, 0, len(calls))
	for _, c := range calls {
		if _, dup := seen[c]; dup {
			continue
		}
		seen[c] = struct{}{}
		unique = append(unique, c)
	}
	for start := 0; start < len(unique); start += balancePrefetchChunk {
		chunk := unique[start:min(start+balancePrefetchChunk, len(unique))]
		readCtx, cancel := context.WithTimeout(ctx, BalanceTimeout)
		results, err := chain.TokenBalancesAtHash(readCtx, client, chainID, chunk, head.Hash)
		cancel()
		if err != nil {
			continue
		}
		for i, res := range results {
			if res.Err == nil && res.Amount != nil {
				snap.balances[chunk[i]] = res.Amount
			}
		}
	}
	return snap
}

// DeployedAt reads factory.deployedAt(receiver) at the recorded head, 0 if undeployed; settling ends 30 days on.
type DeployedAt func(ctx context.Context, chainID uint64, factory, receiver string) (uint64, error)

func DeployedFrom(db rowQuerier, clients map[uint64]*ethclient.Client) DeployedAt {
	return func(ctx context.Context, chainID uint64, factory, receiver string) (uint64, error) {
		client, ok := clients[chainID]
		if !ok {
			return 0, fmt.Errorf("no deployedAt RPC for chain %d", chainID)
		}
		var head chain.Block
		if snap, ok := ctx.Value(roundSnapshotKey{}).(*roundSnapshot); ok && snap.chainID == chainID {
			head = snap.head
		} else {
			var err error
			head, err = Head(ctx, db, chainID)
			if err != nil {
				return 0, fmt.Errorf("deployedAt %s on chain %d: %w", receiver, chainID, err)
			}
		}
		to := common.HexToAddress(factory)
		data := append(crypto.Keccak256([]byte("deployedAt(address)"))[:4],
			common.LeftPadBytes(common.HexToAddress(receiver).Bytes(), 32)...)
		out, err := chain.CallAtHash(ctx, client, to, data, head.Hash)
		if err != nil {
			return 0, fmt.Errorf("deployedAt %s on chain %d: %w", receiver, chainID, err)
		}
		// Empty means no factory there: never read as "not deployed".
		if len(out) != 32 {
			return 0, fmt.Errorf("deployedAt %s on chain %d: %d-byte answer", receiver, chainID, len(out))
		}
		return new(big.Int).SetBytes(out).Uint64(), nil
	}
}

// funded asks the selected RPC whether the receive address holds at least every booked deposit.
func (s *Service) funded(ctx context.Context, tx pgx.Tx, invoiceID string, chainID, finalized uint64, token, receive string) (bool, error) {
	booked, onChain, block, err := s.compare(ctx, tx, invoiceID, chainID, finalized, token, receive)
	if err != nil || onChain == nil {
		return false, err
	}
	if onChain.Cmp(booked) < 0 {
		slog.Warn("receive address holds less than booked; not paid", "invoice", invoiceID,
			"booked", booked.String(), "onChain", onChain.String())
		return false, nil
	}
	return true, Unbooked(ctx, tx, invoiceID, booked, onChain, block)
}

// Unbooked alerts on DustExcess more on chain than booked while every seen transfer is booked: a missed deposit.
func Unbooked(ctx context.Context, tx pgx.Tx, invoiceID string, booked, onChain *big.Int, block uint64) error {
	if onChain.Cmp(booked) <= 0 {
		return nil
	}
	var missed bool
	var decimals int
	if err := tx.QueryRow(ctx, `SELECT c.last_finalized_block >= $2 AND NOT EXISTS (SELECT 1 FROM chain_transfers t
		    WHERE t.invoice_id = i.id AND t.status <> 'reorged' AND NOT t.booked), tk.decimals
		FROM invoices i JOIN chain_cursors c ON c.chain_id = i.chain_id
		JOIN tokens tk ON tk.chain_id = i.chain_id AND tk.contract = i.token_contract WHERE i.id = $1`, invoiceID,
		int64(block)).Scan(&missed, &decimals); err != nil || !missed ||
		new(big.Int).Sub(onChain, booked).Cmp(DustExcess(decimals)) < 0 {
		return err
	}
	slog.Error("ALERT receive address holds money with no booked transfer", "invoice", invoiceID,
		"booked", booked.String(), "onChain", onChain.String(),
		"next", "record the deposit with ops deposit -tx <transaction> <invoice>, then return it with ops return")
	return alertAgainLater(ctx, tx, invoiceID, true)
}

// DustExcess: unexplained dust under 0.01 token can't stop expiry; Arc's rounding leaves it, and anyone can send it.
func DustExcess(decimals int) *big.Int {
	return new(big.Int).Exp(big.NewInt(10), big.NewInt(int64(max(decimals-2, 0))), nil)
}

// balanced asks the selected RPC whether the receive address holds exactly what is booked.
func (s *Service) balanced(ctx context.Context, tx pgx.Tx, invoiceID string, chainID, finalized uint64, token, receive string) (bool, error) {
	var waiting bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM invoice_balance_alerts WHERE invoice_id = $1
		AND next_check_at > now())`, invoiceID).Scan(&waiting); err != nil || waiting {
		return false, err
	}
	booked, onChain, _, err := s.compare(ctx, tx, invoiceID, chainID, finalized, token, receive)
	if err != nil || onChain == nil {
		return false, err
	}
	excess := new(big.Int).Sub(onChain, booked)
	var decimals int
	if excess.Sign() > 0 {
		if err := tx.QueryRow(ctx, "SELECT decimals FROM tokens WHERE chain_id = $1 AND contract = $2", int64(chainID),
			token).Scan(&decimals); err != nil {
			return false, fmt.Errorf("read invoice %s token decimals: %w", invoiceID, err)
		}
	}
	if excess.Cmp(DustExcess(decimals)) >= 0 {
		// A deposit the watcher never saw: an operator records it, then returns it (money-safety.md).
		slog.Error("ALERT receive address holds money with no booked transfer; not expiring", "invoice", invoiceID,
			"booked", booked.String(), "onChain", onChain.String(),
			"next", "record the deposit with ops deposit -tx <transaction> <invoice>, then return it with ops return")
		return false, alertAgainLater(ctx, tx, invoiceID, true)
	} else if excess.Sign() > 0 {
		slog.Warn("receive address holds dust no transfer explains; expiring", "invoice", invoiceID,
			"booked", booked.String(), "onChain", onChain.String())
	}
	if onChain.Cmp(booked) < 0 {
		slog.Error("ALERT receive address holds less than booked; not expiring", "invoice", invoiceID,
			"booked", booked.String(), "onChain", onChain.String())
		return false, alertAgainLater(ctx, tx, invoiceID, false)
	}
	if _, err := tx.Exec(ctx, "DELETE FROM invoice_balance_alerts WHERE invoice_id = $1", invoiceID); err != nil {
		return false, fmt.Errorf("clear invoice %s balance alert: %w", invoiceID, err)
	}
	return true, nil
}

// alertAgainLater backs off from 1 min, doubling to a day; the exponent stops at 11, as more overflows an interval.
func alertAgainLater(ctx context.Context, tx pgx.Tx, invoiceID string, excess bool) error {
	if _, err := tx.Exec(ctx, `INSERT INTO invoice_balance_alerts (invoice_id, alerts, next_check_at, excess)
		VALUES ($1, 1, now() + interval '1 minute', $2)
		ON CONFLICT (invoice_id) DO UPDATE SET alerts = invoice_balance_alerts.alerts + 1, excess = excluded.excess,
		    next_check_at = now() + least(interval '1 minute' * power(2, least(invoice_balance_alerts.alerts, 11)),
		        interval '1 day')`,
		invoiceID, excess); err != nil {
		return fmt.Errorf("record invoice %s balance alert: %w", invoiceID, err)
	}
	return nil
}

// compare: a nil onChain means the RPC is behind the watcher's confirmed head, so nothing is decided yet.
func (s *Service) compare(ctx context.Context, tx pgx.Tx, invoiceID string, chainID, finalized uint64, token, receive string) (booked, onChain *big.Int, block uint64, err error) {
	if booked, err = accountBalance(ctx, tx, invoiceID, "receiver"); err != nil {
		return nil, nil, 0, err
	}
	ctx, cancel := context.WithTimeout(ctx, BalanceTimeout)
	defer cancel()
	onChain, block, err = s.balance(ctx, chainID, token, receive)
	if errors.Is(err, ErrNoHead) {
		slog.Warn("no confirmed head recorded yet; deciding later", "invoice", invoiceID, "chain", chainID)
		return booked, nil, 0, nil
	}
	if err != nil {
		return nil, nil, 0, fmt.Errorf("check invoice %s balance: %w", invoiceID, err)
	}
	if block < finalized {
		slog.Warn("RPC snapshot is behind the finalized block; deciding later", "invoice", invoiceID,
			"rpcBlock", block, "finalized", finalized)
		return booked, nil, block, nil
	}
	return booked, onChain, block, nil
}
