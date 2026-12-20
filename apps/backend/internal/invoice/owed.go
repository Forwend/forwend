package invoice

import (
	"context"
	"fmt"
	"math/big"

	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/forwend/forwend/apps/backend/internal/ledger"
	"github.com/jackc/pgx/v5"
)

// Owed is one row of the Owed to you list; money held for a payer is never a row.
type Owed struct {
	Kind        string // overdue or partlyPaid
	InvoiceID   string
	Number      *int64
	Reference   string
	Title       string
	ClientName  string
	DueDate     string // YYYY-MM-DD
	DaysLate    int
	OptionCount int // above 1 the client chooses: an unpaid row reads in USD
	chain.Asset
	Amount *big.Int
}

// OwedTotal covers every row, not only the page's.
type OwedTotal struct {
	chain.Asset
	Amount *big.Int
}

type OwedPage struct {
	Items  []Owed
	Count  int
	Totals []OwedTotal
}

const DefaultOwedLimit = 50

// Owed compares due dates with today's UTC date; stores and live, when not nil, narrow it.
func (s *Service) Owed(ctx context.Context, profileID string, stores []string, live *bool, limit int) (OwedPage, error) {
	if limit < 1 || limit > MaxLimit {
		return OwedPage{}, fmt.Errorf("%w: limit must be 1 to %d", ErrInvalid, MaxLimit)
	}
	args := []any{profileID, limit}
	where := `invoices.profile_id = $1 AND (invoices.number IS NOT NULL OR invoices.document_kind = 'none')
		AND (invoices.due_date < (now() AT TIME ZONE 'UTC')::date OR invoices.payment_status = 'partially_paid')
		AND ` + StatusColumnsSQL["open"] + ` AND ` + StatusFilterSQL + ` = 'open'`
	if stores != nil {
		args = append(args, stores)
		where += fmt.Sprintf(" AND invoices.store_id = ANY($%d::uuid[])", len(args))
	}
	if live != nil {
		args = append(args, *live)
		where += fmt.Sprintf(" AND ch.livemode = $%d", len(args))
	}
	// MATERIALIZED: the status filter, not the costlier amount left, picks the rows first; totals and count sum in SQL
	// so only the requested page crosses the wire.
	// Planned for this profile on every call: a cached generic plan reads a big profile's invoices one by one.
	rows, err := s.pool.Query(ctx, `WITH owed AS MATERIALIZED (
		SELECT CASE WHEN invoices.due_date < (now() AT TIME ZONE 'UTC')::date THEN 'overdue' ELSE 'partlyPaid' END AS kind,
		    invoices.id, invoices.number, coalesce(invoices.reference, '') AS reference,
		    coalesce(invoices.title, '') AS title, coalesce(invoices.client_name, '') AS client_name,
		    coalesce(to_char(invoices.due_date, 'YYYY-MM-DD'), '') AS due_date,
		    greatest((now() AT TIME ZONE 'UTC')::date - invoices.due_date, 0) AS days_late,
		    invoices.chain_id, invoices.token_contract, t.symbol, t.decimals,
		    invoices.amount - `+ledger.OwedSQL("invoices.option_id")+` AS amount, invoices.created_at
		FROM `+invoicesCurrent+`
		JOIN tokens t ON t.chain_id = invoices.chain_id AND t.contract = invoices.token_contract
		JOIN chains ch ON ch.chain_id = invoices.chain_id
		WHERE `+where+`),
		positive AS MATERIALIZED (SELECT * FROM owed WHERE amount > 0),
		top_page AS (
		    SELECT kind, id, number, reference, title, client_name, due_date, days_late,
		        chain_id, token_contract, symbol, decimals, amount, created_at
		    FROM positive
		    ORDER BY CASE kind WHEN 'overdue' THEN 0 ELSE 1 END, days_late DESC, number DESC NULLS LAST, created_at DESC, id
		    LIMIT $2
		),
		page AS (
		    SELECT row_number() OVER (ORDER BY CASE kind WHEN 'overdue' THEN 0 ELSE 1 END, days_late DESC,
		        number DESC NULLS LAST, created_at DESC, id) AS ord,
		        kind, id, number, reference, title, client_name, due_date, days_late,
		        (SELECT count(*) FROM invoices o WHERE o.id = top_page.id OR o.main_id = top_page.id) AS option_count,
		        chain_id, token_contract, symbol, decimals, amount
		    FROM top_page
		),
		totals AS (
		    SELECT chain_id, token_contract, symbol, decimals, sum(amount) AS amount, count(*) AS cnt
		    FROM positive
		    GROUP BY chain_id, token_contract, symbol, decimals
		)
		SELECT 0 AS row_kind, ord, kind, id, number, reference, title, client_name, due_date, days_late, option_count,
		    chain_id, token_contract, symbol, decimals, amount::text, 0::bigint
		FROM page
		UNION ALL
		SELECT 1 AS row_kind, 0::bigint, '', '', NULL::bigint, '', '', '', '', 0, 0,
		    chain_id, token_contract, symbol, decimals, amount::text, cnt
		FROM totals
		ORDER BY 1, 2, 12, 13`,
		append([]any{pgx.QueryExecModeCacheDescribe}, args...)...)
	if err != nil {
		return OwedPage{}, fmt.Errorf("read owed: %w", err)
	}
	defer rows.Close()
	page := OwedPage{Items: []Owed{}, Totals: []OwedTotal{}}
	for rows.Next() {
		var rowKind int
		var ord, cnt int64
		var o Owed
		var amount string
		if err := rows.Scan(&rowKind, &ord, &o.Kind, &o.InvoiceID, &o.Number, &o.Reference,
			&o.Title, &o.ClientName, &o.DueDate, &o.DaysLate, &o.OptionCount, &o.ChainID, &o.Token, &o.Symbol, &o.Decimals,
			&amount, &cnt); err != nil {
			return OwedPage{}, fmt.Errorf("read owed: %w", err)
		}
		amt, _ := new(big.Int).SetString(amount, 10)
		if rowKind == 0 {
			o.Amount = amt
			page.Items = append(page.Items, o)
		} else {
			page.Count += int(cnt)
			page.Totals = append(page.Totals, OwedTotal{Asset: o.Asset, Amount: amt})
		}
	}
	if err := rows.Err(); err != nil {
		return OwedPage{}, fmt.Errorf("read owed: %w", err)
	}
	return page, nil
}
