// Package activity lists a profile's invoices, deposits and wallet transfers, newest first, in cursor pages.
package activity

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"math/big"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
	"github.com/forwend/forwend/apps/backend/internal/ledger"
	"github.com/forwend/forwend/apps/backend/internal/search"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	Invoice = "invoice"
	Deposit = "deposit"
)

const (
	DefaultLimit = 50
	MaxLimit     = 100
)

var ErrInvalid = errors.New("invalid activity request")

// Item is an invoice or a non-reorged deposit.
type Item struct {
	PaymentStatus string
	Confirming    bool
	Kind          string
	At            time.Time
	InvoiceID     string
	chain.Asset
	Amount                     *big.Int
	Status                     string
	TxHash                     string
	OptionCount                int
	Closed                     bool     // false for a deposit
	Held                       bool     // false for an invoice
	MerchantAmount, HeldAmount *big.Int // add up to Amount; nil until booked
	Number                     *int64   // nil for a checkout session
	Reference                  string
	ClientName                 string
	Title                      string
	key                        string
}

type Page struct {
	Items      []Item
	NextCursor string // "" on the last page
}

type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}

// heldSQL: the owner gets none of transfer t on option row i; the kind filter lets it use its index.
const heldSQL = `CASE WHEN t.booked THEN NOT EXISTS (SELECT 1 FROM ledger_transactions x
    JOIN ledger_entries e ON e.transaction_id = x.id WHERE x.chain_transfer_id = t.id
    AND x.kind IN ` + ledger.DepositKindsSQL + ` AND e.account = 'recipient_payable') OR i.payment_status = 'expired_partially_paid'
  ELSE t.block_time > i.closes_at OR i.payment_status IN ('paid', 'expired', 'expired_partially_paid', 'canceled')
    OR coalesce((SELECT m.chosen_id <> i.id FROM invoices m WHERE m.id = coalesce(i.main_id, i.id)), false) END`

// settleTxSQL reads invoice row "invoices"; "" before it settles.
const settleTxSQL = `coalesce((SELECT s.tx_hash FROM settlement_intents s WHERE s.invoice_id = invoices.option_id
  AND s.status = 'confirmed'), '')`

// merchantSQL is the part of booked transfer t the owner gets: none once a partly paid expiry moved it to the payer.
const merchantSQL = `CASE WHEN t.booked THEN CASE WHEN i.payment_status = 'expired_partially_paid' THEN 0
  ELSE (` + invoice.DepositPaidSQL + `)::numeric END END`

// List filters invoices and deposits by payment state; held deposits appear only without a filter.
func (s *Service) List(ctx context.Context, profileID, cursor string, limit int, status, state string, q search.Query) (Page, error) {
	if limit < 1 || limit > MaxLimit {
		return Page{}, fmt.Errorf("%w: limit must be 1 to %d", ErrInvalid, MaxLimit)
	}
	if status != "" && !slices.Contains(invoice.StatusFilters, status) {
		return Page{}, fmt.Errorf("%w: status must be one of %v", ErrInvalid, invoice.StatusFilters)
	}
	if state != "" && !slices.Contains(invoice.PaymentStates, state) {
		return Page{}, fmt.Errorf("%w: state must be one of %v", ErrInvalid, invoice.PaymentStates)
	}
	// Each condition is added only when used: a cached generic plan of "$n IS NULL OR ..." never uses the index.
	args := []any{profileID, limit + 1}
	arg := func(v any) string {
		args = append(args, v)
		return fmt.Sprintf("$%d", len(args))
	}
	invoices := "invoices.profile_id = $1 AND invoices.number IS NOT NULL AND " + inMode("invoices.chain_id")
	deposits := "t.profile_id = $1 AND t.chain_id = mc.chain_id AND t.status <> 'reorged'"
	depositsFrom := "chain_transfers t"
	// The key breaks ties, so pages never skip or repeat an item.
	if cursor != "" {
		after, kind, afterKey, afterID, err := decode(cursor)
		if err != nil {
			return Page{}, err
		}
		at := arg(after)
		if kind == Invoice {
			invoices += " AND (invoices.created_at, invoices.id) < (" + at + ", " + arg(afterKey) + ")"
			deposits += " AND t.deposit_at < " + at
		} else {
			invoices += " AND invoices.created_at <= " + at
			deposits += " AND (t.deposit_at, t.id) < (" + at + ", " + arg(afterID) + ")"
		}
	}
	if status != "" {
		filter := arg(status)
		match := invoice.StatusColumnsSQL[status] + " AND (" + filter + " = 'paid' AND invoices.payment_status = 'paid' OR " +
			invoice.ListStatusFilterSQL + " = " + filter + ")"
		invoices += " AND " + match
		deposits += " AND NOT " + heldSQL + " AND " + match
	}
	if state != "" {
		match := invoice.PaymentStateColumnsSQL[state] + " AND " + invoice.PaymentStateSQL + " = " + arg(state)
		invoices += " AND " + match
		deposits += " AND NOT " + heldSQL + " AND " + match
	}
	if status != "" || state != "" {
		depositsFrom += " JOIN invoices i ON i.id = t.invoice_id JOIN invoices_current invoices ON invoices.id = coalesce(i.main_id, i.id)"
	}
	if q.Like != nil {
		like := arg(*q.Like)
		amount := "NULL"
		if q.Amount != nil {
			amount = arg(*q.Amount)
		}
		token := func(chainID, contract, value string) string {
			return "EXISTS (SELECT 1 FROM tokens tk WHERE tk.chain_id = " + chainID + " AND tk.contract = " + contract +
				" AND (tk.symbol ILIKE " + like + " OR " + value + " = " + amount + "::numeric * 10::numeric ^ tk.decimals))"
		}
		invoices += " AND (" + settleTxSQL + " ILIKE " + like + " OR " +
			token("invoices.chain_id", "invoices.token_contract", "invoices.amount") + ")"
		deposits += " AND (t.tx_hash ILIKE " + like + " OR " + token("t.chain_id", "t.token_contract", "t.amount") + ")"
	}
	// Planned for this profile on every call: a cached generic plan reads a big profile's invoices one by one.
	rows, err := s.pool.Query(ctx, `
		SELECT a.kind, a.at, a.key, invoices.id, a.chain_id, a.token, tk.symbol, tk.decimals, a.amount::text, a.status,
		    CASE a.kind WHEN 'invoice' THEN `+settleTxSQL+` ELSE t.tx_hash END,
		    CASE a.kind WHEN 'invoice' THEN (SELECT count(*) FROM invoices o WHERE o.id = invoices.id OR o.main_id = invoices.id)
		        ELSE 1 END,
		    `+invoice.ClosedSQL+`, CASE a.kind WHEN 'deposit' THEN `+heldSQL+` ELSE false END,
		    invoices.payment_status, `+invoice.ConfirmingSQL+`, (`+merchantSQL+`)::text, (t.amount - (`+merchantSQL+`))::text,
		    invoices.number, coalesce(invoices.reference, ''),
		    coalesce(invoices.client_name, ''), coalesce(invoices.title, '')
		FROM (
		    (SELECT 'invoice' AS kind, invoices.created_at AS at, invoices.id AS key, invoices.id AS invoice_id,
		         NULL::bigint AS transfer_id, invoices.chain_id, invoices.token_contract AS token, invoices.amount,
		         invoices.payment_status AS status
		     FROM invoices_current invoices WHERE `+invoices+`
		     ORDER BY invoices.created_at DESC, invoices.id DESC LIMIT $2)
		    UNION ALL
		    (SELECT 'deposit', d.at, d.key, d.invoice_id, d.transfer_id, d.chain_id, d.token, d.amount, d.status
		     FROM chains mc JOIN profiles mp ON mp.id = $1 AND mc.livemode = mp.livemode
		     CROSS JOIN LATERAL (
		         SELECT t.deposit_at AS at, t.id::text AS key, t.invoice_id, t.id AS transfer_id,
		                t.chain_id, t.token_contract AS token, t.amount, t.status
		         FROM `+depositsFrom+` WHERE `+deposits+`
		         ORDER BY t.deposit_at DESC, t.id DESC LIMIT $2
		     ) d
		     ORDER BY d.at DESC, d.transfer_id DESC LIMIT $2)
		) a JOIN tokens tk ON tk.chain_id = a.chain_id AND tk.contract = a.token
		LEFT JOIN chain_transfers t ON t.id = a.transfer_id LEFT JOIN invoices i ON i.id = t.invoice_id
		JOIN invoices_current invoices ON invoices.id = coalesce(i.main_id, a.invoice_id)
		ORDER BY a.at DESC, a.kind, a.transfer_id DESC, a.key DESC LIMIT $2`, append([]any{pgx.QueryExecModeCacheDescribe}, args...)...)
	if err != nil {
		return Page{}, fmt.Errorf("read activity: %w", err)
	}
	items, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Item, error) {
		var it Item
		var amount string
		var merchant, held *string
		err := row.Scan(&it.Kind, &it.At, &it.key, &it.InvoiceID, &it.ChainID, &it.Token, &it.Symbol, &it.Decimals,
			&amount, &it.Status, &it.TxHash, &it.OptionCount, &it.Closed, &it.Held, &it.PaymentStatus,
			&it.Confirming, &merchant, &held, &it.Number, &it.Reference, &it.ClientName, &it.Title)
		it.Amount, _ = new(big.Int).SetString(amount, 10)
		if merchant != nil && held != nil {
			it.MerchantAmount, _ = new(big.Int).SetString(*merchant, 10)
			it.HeldAmount, _ = new(big.Int).SetString(*held, 10)
		}
		return it, err
	})
	if err != nil {
		return Page{}, fmt.Errorf("read activity: %w", err)
	}
	page := Page{Items: items}
	if len(items) > limit {
		page.Items = items[:limit]
		last := page.Items[limit-1]
		page.NextCursor = encode(last.At, last.Kind, last.key)
	}
	return page, nil
}

// A cursor is the last item's time (Unix microseconds, Postgres' precision), kind and key.
func encode(at time.Time, kind, key string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(fmt.Sprintf("%d|%s|%s", at.UnixMicro(), kind, key)))
}

func decode(cursor string) (time.Time, string, string, int64, error) {
	raw, err := base64.RawURLEncoding.DecodeString(cursor)
	parts := strings.SplitN(string(raw), "|", 3)
	if err != nil || len(parts) != 3 || (parts[1] != Invoice && parts[1] != Deposit) ||
		!utf8.ValidString(parts[2]) || strings.ContainsRune(parts[2], 0) {
		return time.Time{}, "", "", 0, fmt.Errorf("%w: cursor is not one this API returned", ErrInvalid)
	}
	micros, err := strconv.ParseInt(parts[0], 10, 64)
	if err != nil {
		return time.Time{}, "", "", 0, fmt.Errorf("%w: cursor is not one this API returned", ErrInvalid)
	}
	var id int64
	if parts[1] == Deposit {
		id, err = strconv.ParseInt(parts[2], 10, 64)
		if err != nil {
			return time.Time{}, "", "", 0, fmt.Errorf("%w: cursor is not one this API returned", ErrInvalid)
		}
	}
	return time.UnixMicro(micros), parts[1], parts[2], id, nil
}
