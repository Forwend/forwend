package invoice

import (
	"context"
	"fmt"
	"time"
)

// Views counts the pay page's loads; nothing says who loaded it.
type Views struct {
	Count           int64
	FirstAt, LastAt time.Time // zero before the first load
}

func (s *Service) CountView(ctx context.Context, payToken string) error {
	id, ok := idOf(payToken)
	if !ok {
		return ErrNotFound
	}
	tag, err := s.pool.Exec(ctx, `INSERT INTO invoice_views (invoice_id) SELECT id FROM invoices WHERE id = $1
		ON CONFLICT (invoice_id) DO UPDATE SET last_at = now(), views = invoice_views.views + 1`, id)
	if err != nil {
		return fmt.Errorf("count invoice %s view: %w", id, err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}
