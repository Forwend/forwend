package invoice

import (
	"context"
	"fmt"
	"math/big"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/jackc/pgx/v5"
)

const MaxEvents = 50

// Event is a paid, settled or held-money event; Amount is the option's, the settled or the newly held amount.
type Event struct {
	Title     string
	ID        int64
	Kind      string
	InvoiceID string
	Number    *int64
	chain.Asset
	Amount *big.Int
	At     time.Time
}

// Events: the caller checks access to the profile; non-nil stores and live narrow it.
func (s *Service) Events(ctx context.Context, profileID string, limit int, stores []string, live *bool) ([]Event,
	error) {
	if limit < 1 || limit > MaxEvents {
		return nil, fmt.Errorf("%w: limit must be 1 to %d", ErrInvalid, MaxEvents)
	}
	args := []any{profileID, limit}
	// Driven by outbox_events_profile_bell; m.profile_id double-checks ownership.
	where := `e.profile_id = $1 AND m.profile_id = $1 AND e.kind IN ('invoice.paid', 'invoice.settled', 'invoice.held')
		  AND m.main_id IS NULL`
	if stores != nil {
		args = append(args, stores)
		where += fmt.Sprintf(" AND m.store_id = ANY($%d::uuid[])", len(args))
	}
	if live != nil {
		args = append(args, *live)
		where += fmt.Sprintf(" AND c.livemode = $%d", len(args))
	}
	rows, err := s.pool.Query(ctx, `SELECT e.id, e.kind, m.id, m.number, o.chain_id, o.token_contract, t.symbol, t.decimals, coalesce(m.title,''),
		    coalesce(e.payload->>'amount', o.amount::text), e.created_at
		FROM outbox_events e JOIN invoices m ON m.id = e.invoice_id
		JOIN chains c ON c.chain_id = m.chain_id
		JOIN invoices o ON o.id = e.payload->>'option' JOIN tokens t ON t.chain_id = o.chain_id AND t.contract = o.token_contract
		WHERE `+where+`
		ORDER BY e.id DESC LIMIT $2`, args...)
	if err != nil {
		return nil, fmt.Errorf("read events: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Event, error) {
		var e Event
		var amount string
		err := row.Scan(&e.ID, &e.Kind, &e.InvoiceID, &e.Number, &e.ChainID, &e.Token, &e.Symbol, &e.Decimals, &e.Title, &amount, &e.At)
		e.Amount, _ = new(big.Int).SetString(amount, 10)
		return e, err
	})
}
