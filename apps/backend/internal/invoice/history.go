package invoice

import (
	"context"
	"fmt"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/history"
)

type HistoryEvent struct {
	ID    int64
	Kind  string
	Actor history.Actor
	At    time.Time
	history.Data
}

func readHistoryFor(ctx context.Context, db paymentReader, ids []string) (map[string][]HistoryEvent, error) {
	rows, err := db.Query(ctx, `SELECT invoice_id, id, kind, actor, at, data FROM history_events
		WHERE invoice_id = ANY($1::text[]) ORDER BY invoice_id, id DESC`, ids)
	if err != nil {
		return nil, fmt.Errorf("read invoice history: %w", err)
	}
	defer rows.Close()
	out := make(map[string][]HistoryEvent, len(ids))
	for rows.Next() {
		var id string
		var e HistoryEvent
		if err := rows.Scan(&id, &e.ID, &e.Kind, &e.Actor, &e.At, &e.Data); err != nil {
			return nil, fmt.Errorf("read invoice history: %w", err)
		}
		out[id] = append(out[id], e)
	}
	return out, rows.Err()
}
