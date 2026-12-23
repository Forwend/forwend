package activity

import (
	"context"
	"encoding/base64"
	"fmt"
	"math/big"
	"strconv"
	"strings"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
	"github.com/forwend/forwend/apps/backend/internal/ledger"
	"github.com/forwend/forwend/apps/backend/internal/search"
	"github.com/jackc/pgx/v5"
)

// Transfer is an enabled-token, non-reorged transfer of the profile's wallet; At is the block time.
type Transfer struct {
	chain.Asset
	Direction       string
	Amount          *big.Int
	Counterparty    string
	TxHash          string
	LogIndex        uint64
	At              time.Time
	Status          string
	Invoice         *TransferInvoice
	Payment         *TransferPayment
	Label           string
	FeePaid         *big.Int // base units; 0 if Forwend paid, nil if unknown
	RecordsCurrency string   // "" for none
	fx              *rates
	own             bool
	agent           bool
	refund          bool // a payment sent back to the profile's own wallet
	id              int64
}

// rates are USD and the records currency per 1 EUR, on the ECB day that values a transfer.
type rates struct {
	day      time.Time
	usd, cur *big.Rat
}

var transferBaseSQL = `
	SELECT t.id, t.chain_id, t.token_contract, tk.symbol, tk.decimals, t.direction, t.amount::text, t.counterparty,
	       t.tx_hash, t.log_index, t.block_time, t.status, inv.id, inv.number, inv.client_name,
        inv.document_kind, inv.policy_exception, inv.unreconciled, inv.fees,
	       EXISTS (SELECT 1 FROM profile_wallets ow JOIN profiles op ON op.id = ow.profile_id
	               WHERE op.user_id = p.user_id AND op.id <> p.id AND ow.chain_family = t.chain_family
	                 AND ow.address = t.counterparty),
	       ` + agentPaymentSQL + `,
	       EXISTS (SELECT 1 FROM receiver_outflows rf WHERE t.direction = 'in' AND rf.kind = 'refund'
	               AND rf.chain_id = t.chain_id AND rf.block_hash = t.block_hash AND rf.transfer_log_index = t.log_index
	               AND rf.destination = t.wallet_address),
	       coalesce(l.label, ''), coalesce(p.records_currency, ''), fx.day, fx.usd::text, fx.cur::text,
	       (SELECT x.fee_paid::text FROM sends x WHERE t.direction = 'out' AND x.chain_id = t.chain_id
	            AND x.tx_hash = t.tx_hash AND x.from_address = t.wallet_address AND x.token_contract = t.token_contract
	            AND x.to_address = t.counterparty AND x.amount = t.amount)
	FROM wallet_transfers t
	JOIN profile_wallets w ON w.chain_family = t.chain_family AND w.address = t.wallet_address
	JOIN profiles p ON p.id = w.profile_id
	JOIN tokens tk ON tk.chain_id = t.chain_id AND tk.contract = t.token_contract
	LEFT JOIN LATERAL (SELECT m.id, m.number, m.client_name, m.document_kind,
                       coalesce(evidence.policy_exception,'') AS policy_exception, ` + ledger.UnreconciledSQL("o.id") + ` AS unreconciled,
                       (SELECT sum(f.amount)::text FROM receiver_outflows f WHERE f.invoice_id = o.id
                            AND f.tx_hash = evidence.tx_hash AND f.kind IN ('network_fee', 'platform_fee')
                            AND f.ledger_transaction_id IS NOT NULL) AS fees
                    FROM invoices o JOIN invoices m ON m.id = coalesce(o.main_id, o.id)
	                   JOIN receiver_outflows evidence ON evidence.invoice_id = o.id AND evidence.kind = 'settlement'
                    WHERE t.direction = 'in' AND o.chain_id = t.chain_id AND o.token_contract = t.token_contract
                      AND o.receive_address = t.counterparty AND evidence.destination = t.wallet_address AND evidence.destination = o.recipient_address
                      AND evidence.tx_hash = t.tx_hash AND evidence.block_hash = t.block_hash
                      AND evidence.transfer_log_index = t.log_index AND evidence.amount = t.amount
                      AND evidence.ledger_transaction_id IS NOT NULL
                      AND m.profile_id = p.id) inv ON true
	LEFT JOIN transfer_labels l ON l.profile_id = p.id AND l.chain_id = t.chain_id AND l.tx_hash = t.tx_hash
	     AND l.log_index = t.log_index
	LEFT JOIN LATERAL (SELECT u.day, u.per_eur AS usd, CASE WHEN p.records_currency = 'EUR' THEN 1 ELSE c.per_eur END AS cur
	                   FROM ecb_rates u LEFT JOIN ecb_rates c ON c.currency = p.records_currency AND c.day = u.day
	                   WHERE p.records_currency IS NOT NULL AND u.currency = 'USD'
	                     AND u.day <= (to_timestamp(t.block_time) AT TIME ZONE 'UTC')::date
	                     -- The ECB closes at most 4 days in a row (Easter): an older rate is a missed read, so none.
	                     AND u.day > (to_timestamp(t.block_time) AT TIME ZONE 'UTC')::date - 7
	                   ORDER BY u.day DESC LIMIT 1) fx ON true
	WHERE w.profile_id = $1 AND t.status <> 'reorged' AND ` + inMode("t.chain_id")

var transferSQL = transferBaseSQL + " AND " + notFee

// notFee leaves out a send's network fee (paymaster, Tempo fee manager): the send's row shows it as fee paid.
// Split by send lookup so Postgres uses sends_tx and sends_unsigned_approved instead of scanning sends_wallet.
var notFee = `NOT EXISTS (SELECT 1 FROM sends fs WHERE ` + chain.PaymasterFee("t", "fs") + `) AND ` + tempoNotFee("t", "fs")

// tempoNotFee splits chain.TempoFee's tx_hash OR unsigned-approved check into separate EXISTS subqueries.
func tempoNotFee(t, s string) string {
	feeManager := "'" + strings.ToLower(chain.TempoFeeManager.Hex()) + "'"
	same := `tm.chain_id = ` + t + `.chain_id AND tm.tx_hash = ` + t + `.tx_hash AND tm.wallet_address = ` + t +
		`.wallet_address AND tm.token_contract = ` + t + `.token_contract AND tm.direction = 'out' AND ` +
		`tm.status <> 'reorged'`
	common := s + `.gas_limit IS NOT NULL AND ` + s + `.chain_id = ` + t + `.chain_id AND ` + s + `.from_address = ` +
		t + `.wallet_address AND ` + s + `.token_contract = ` + t + `.token_contract`
	feeCap := `(SELECT coalesce(sum(tm.amount), 0) FROM wallet_transfers tm WHERE ` + same + ` AND tm.counterparty = ` +
		feeManager + `) <= ` + s + `.network_fee`
	signed := `EXISTS (SELECT 1 FROM sends ` + s + ` WHERE ` + common + ` AND ` + s + `.tx_hash = ` + t + `.tx_hash AND ` +
		feeCap + `)`
	unsigned := `EXISTS (SELECT 1 FROM sends ` + s + ` WHERE ` + common + ` AND ` + s + `.tx_hash IS NULL AND ` + s +
		`.approved_at IS NOT NULL AND ` + t + `.created_at >= ` + s + `.approved_at AND (` + s +
		`.status = 'approved' OR ` + s + `.status = 'expired' AND ` + t + `.created_at < ` + s +
		`.finished_at + interval '1 hour') AND EXISTS (SELECT 1 FROM wallet_transfers tm WHERE ` + same +
		` AND tm.counterparty = ` + s + `.to_address AND tm.amount = ` + s + `.amount) AND ` + feeCap + `)`
	return `NOT (` + t + `.direction = 'out' AND ` + t + `.counterparty = ` + feeManager + ` AND (` + signed + ` OR ` +
		unsigned + `))`
}

// inMode keeps rows on chains of profile $1's current mode.
func inMode(chainID string) string {
	return "EXISTS (SELECT 1 FROM chains mc JOIN profiles mp ON mp.id = $1 WHERE mc.chain_id = " + chainID +
		" AND mc.livemode = mp.livemode)"
}

// ListedSQL hides incoming dust under 0.10 USD (look-alike address spam), except settlements, own transfers and AI
// agents' x402 payments, which Forwend verified and settled.
// t is the wallet transfer, tk its token and w its profile wallet.
const ListedSQL = `(t.direction = 'out' OR t.amount >= (10::numeric ^ (tk.decimals - 1))
	OR EXISTS (SELECT 1 FROM receiver_outflows o WHERE o.kind = 'settlement' AND o.chain_id = t.chain_id
	    AND o.tx_hash = t.tx_hash AND o.block_hash = t.block_hash AND o.transfer_log_index = t.log_index
	    AND o.destination = t.wallet_address)
	OR EXISTS (SELECT 1 FROM profiles p JOIN profiles op ON op.user_id = p.user_id AND op.id <> p.id
	    JOIN profile_wallets ow ON ow.profile_id = op.id
	    WHERE p.id = w.profile_id AND ow.chain_family = t.chain_family AND ow.address = t.counterparty)
	OR ` + agentPaymentSQL + `)`

// agentPaymentSQL: transfer t into profile wallet w is an AI agent's settled x402 payment to that profile.
const agentPaymentSQL = `EXISTS (SELECT 1 FROM x402_payments x WHERE t.direction = 'in' AND x.status = 'settled'
	AND x.tx_hash = t.tx_hash AND x.chain_id = t.chain_id AND x.token_contract = t.token_contract
	AND x.payer = t.counterparty AND x.pay_to = t.wallet_address AND x.amount = t.amount
	AND x.profile_id = w.profile_id)`

// IncomingCap bounds IncomingSince: a wallet sprayed with dust is read up to its newest transfers, never in full.
const IncomingCap = 100

// IncomingSince counts the incoming transfers since `since` that the transactions list shows, among the newest
// IncomingCap incoming ones; more is true when older incoming transfers in the range were not looked at.
func (s *Service) IncomingSince(ctx context.Context, profileID string, since time.Time) (count int, more bool, err error) {
	// Only the newest rows get the list's dust rule, whose lookups run per row. Fee transfers are outgoing, so
	// notFee never removes an incoming one.
	rows, err := s.pool.Query(ctx, `SELECT `+ListedSQL+` FROM (
		SELECT t.chain_id, t.chain_family, t.token_contract, t.tx_hash, t.block_hash, t.log_index, t.wallet_address,
		       t.counterparty, t.amount, t.direction, t.block_time, w.profile_id
		FROM profile_wallets w
		JOIN wallet_transfers t ON t.chain_family = w.chain_family AND t.wallet_address = w.address
		JOIN chains mc ON mc.chain_id = t.chain_id AND mc.livemode = (SELECT livemode FROM profiles WHERE id = $1)
		WHERE w.profile_id = $1 AND t.status <> 'reorged' AND t.direction = 'in' AND t.block_time >= $2
		ORDER BY t.block_time DESC LIMIT $3) t
		JOIN tokens tk ON tk.chain_id = t.chain_id AND tk.contract = t.token_contract
		CROSS JOIN LATERAL (SELECT t.profile_id) w
		ORDER BY t.block_time DESC`, profileID, since.Unix(), IncomingCap+1)
	if err != nil {
		return 0, false, fmt.Errorf("count incoming transfers: %w", err)
	}
	listed, err := pgx.CollectRows(rows, pgx.RowTo[bool])
	if err != nil {
		return 0, false, fmt.Errorf("count incoming transfers: %w", err)
	}
	more = len(listed) > IncomingCap
	for _, shown := range listed[:min(len(listed), IncomingCap)] {
		if shown {
			count++
		}
	}
	return count, more, nil
}

func scanTransfer(row pgx.CollectableRow) (Transfer, error) {
	var (
		t                             Transfer
		amount                        string
		at                            int64
		invoiceID, client             *string
		documentKind, policyException *string
		unreconciled                  *bool
		number                        *int64
		day                           *time.Time
		usd, cur, fee, fees           *string
	)
	err := row.Scan(&t.id, &t.ChainID, &t.Token, &t.Symbol, &t.Decimals, &t.Direction, &amount, &t.Counterparty,
		&t.TxHash, &t.LogIndex, &at, &t.Status, &invoiceID, &number, &client, &documentKind, &policyException, &unreconciled, &fees, &t.own, &t.agent, &t.refund, &t.Label,
		&t.RecordsCurrency, &day, &usd, &cur, &fee)
	if err != nil {
		return t, err
	}
	if fee != nil {
		t.FeePaid, _ = new(big.Int).SetString(*fee, 10)
	}
	if day != nil && usd != nil && cur != nil {
		t.fx = &rates{day: *day}
		t.fx.usd, _ = new(big.Rat).SetString(*usd)
		t.fx.cur, _ = new(big.Rat).SetString(*cur)
	}
	t.Amount, _ = new(big.Int).SetString(amount, 10)
	t.At = time.Unix(at, 0).UTC()
	if invoiceID != nil {
		t.Payment = &TransferPayment{ID: *invoiceID, DocumentKind: invoice.DocumentKind(*documentKind),
			PolicyException: *policyException, Unreconciled: *unreconciled}
		if fees != nil {
			t.Payment.Fees, _ = new(big.Int).SetString(*fees, 10)
		}
		if number != nil && t.Payment.DocumentKind == invoice.DocumentInvoice {
			t.Invoice = &TransferInvoice{ID: *invoiceID, Number: *number}
			if client != nil {
				t.Invoice.ClientName = *client
			}
		}
	}

	return t, err
}

type TransferPage struct {
	Items      []Transfer
	NextCursor string // "" on the last page
}

// Transfers returns a page, newest first; direction "" means both. The caller has checked access.
func (s *Service) Transfers(ctx context.Context, profileID, cursor string, limit int, direction string,
	q search.Query) (TransferPage, error) {
	if limit < 1 || limit > MaxLimit {
		return TransferPage{}, fmt.Errorf("%w: limit must be 1 to %d", ErrInvalid, MaxLimit)
	}
	if direction != "" && direction != "in" && direction != "out" {
		return TransferPage{}, fmt.Errorf("%w: direction must be in or out", ErrInvalid)
	}
	// Each condition is added only when used so Postgres walks wallet_transfers_wallet_order.
	args := []any{profileID, limit + 1}
	arg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}
	where := `t.chain_family = w.chain_family AND t.wallet_address = w.address AND t.status <> 'reorged' AND ` +
		ListedSQL + ` AND ` + inMode("t.chain_id") + ` AND ` + notFee
	if cursor != "" {
		at, id, err := decodeTransfer(cursor)
		if err != nil {
			return TransferPage{}, err
		}
		where += " AND (t.block_time, t.id) < (" + arg(at) + ", " + arg(id) + ")"
	}
	if direction != "" {
		where += " AND t.direction = " + arg(direction)
	}
	if q.Like != nil {
		if hex, hexLen := exactHexSearch(*q.Like); hexLen == 40 {
			where += " AND t.counterparty = " + arg(hex)
		} else if hexLen == 64 {
			where += " AND t.tx_hash = " + arg(hex)
		} else {
			like := arg(*q.Like)
			match := "t.counterparty ILIKE " + like + " OR t.tx_hash ILIKE " + like + " OR tk.symbol ILIKE " + like
			if q.Amount != nil {
				match += " OR t.amount = " + arg(*q.Amount) + "::numeric * 10::numeric ^ tk.decimals"
			}
			where += " AND (" + match + ")"
		}
	}
	// The row id breaks ties so pages never skip or repeat. The page is picked first along
	// wallet_transfers_wallet_order; the joins then run for those rows alone without re-running notFee.
	rows, err := s.pool.Query(ctx, `WITH page AS (
		SELECT p.id, p.block_time FROM profile_wallets w CROSS JOIN LATERAL (
		    SELECT t.id, t.block_time FROM wallet_transfers t
		    JOIN tokens tk ON tk.chain_id = t.chain_id AND tk.contract = t.token_contract
		    WHERE `+where+`
		    ORDER BY t.block_time DESC, t.id DESC LIMIT $2) p
		WHERE w.profile_id = $1 ORDER BY p.block_time DESC, p.id DESC LIMIT $2)`+transferBaseSQL+`
		  AND t.id = ANY(ARRAY(SELECT id FROM page)) ORDER BY t.block_time DESC, t.id DESC`,
		append([]any{pgx.QueryExecModeCacheDescribe}, args...)...)
	if err != nil {
		return TransferPage{}, fmt.Errorf("read wallet transfers: %w", err)
	}
	items, err := pgx.CollectRows(rows, scanTransfer)
	if err != nil {
		return TransferPage{}, fmt.Errorf("read wallet transfers: %w", err)
	}
	page := TransferPage{Items: items}
	if len(items) > limit {
		page.Items = items[:limit]
		last := page.Items[limit-1]
		page.NextCursor = base64.RawURLEncoding.EncodeToString([]byte(fmt.Sprintf("%d|%d", last.At.Unix(), last.id)))
	}
	return page, nil
}

// exactHexSearch returns a lowercased 0x-prefixed 40-hex address or 64-hex hash from a search ILIKE pattern.
func exactHexSearch(like string) (string, int) {
	if !strings.HasPrefix(like, "%") || !strings.HasSuffix(like, "%") || len(like) < 4 {
		return "", 0
	}
	raw := like[1 : len(like)-1]
	if (len(raw) != 42 && len(raw) != 66) || (!strings.HasPrefix(raw, "0x") && !strings.HasPrefix(raw, "0X")) {
		return "", 0
	}
	for i := 2; i < len(raw); i++ {
		c := raw[i]
		if (c < '0' || c > '9') && (c < 'a' || c > 'f') && (c < 'A' || c > 'F') {
			return "", 0
		}
	}
	return strings.ToLower(raw), len(raw) - 2
}

func decodeTransfer(cursor string) (at, id int64, err error) {
	raw, err := base64.RawURLEncoding.DecodeString(cursor)
	parts := strings.Split(string(raw), "|")
	if err == nil && len(parts) == 2 {
		if at, err = strconv.ParseInt(parts[0], 10, 64); err == nil {
			if id, err = strconv.ParseInt(parts[1], 10, 64); err == nil {
				return at, id, nil
			}
		}
	}
	return 0, 0, fmt.Errorf("%w: cursor is not one this API returned", ErrInvalid)
}
