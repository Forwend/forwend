package invoice

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/history"
	"github.com/forwend/forwend/apps/backend/internal/outbox"
	"github.com/jackc/pgx/v5"
)

// Send to client limit per invoice; outbox.MaxClientEmails caps all the user's client emails.
const SendEvery = 24 * time.Hour

var (
	ErrNoClientEmail = errors.New("invoice has no client email")
	ErrClosed        = errors.New("invoice is closed")
)

type Send struct {
	Step                          string
	RequestedAt, SentAt, FailedAt time.Time
}

// Send is idempotent per (profile, key); it locks the profile row (as Create does), then the user's; allow goes last.
func (s *Service) Send(ctx context.Context, profileID, id, key string, allow func() time.Duration) (inv Invoice,
	queued bool, err error) {
	id = strings.ToLower(id)
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "SELECT 1 FROM profiles WHERE id = $1 FOR NO KEY UPDATE", profileID); err != nil {
			return fmt.Errorf("lock profile %s: %w", profileID, err)
		}
		var keyed string
		err := tx.QueryRow(ctx, `SELECT invoice_id FROM outbox_events
			WHERE profile_id = $1 AND kind = '`+outbox.Sent+`' AND idempotency_key = $2`, profileID, key).Scan(&keyed)
		if err == nil && keyed != id {
			return ErrConflict
		} else if err == nil {
			return nil
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("read invoice %s send: %w", id, err)
		}
		var email, status string
		err = tx.QueryRow(ctx, "SELECT coalesce(client_email, ''), "+StatusFilterSQL+" FROM "+invoicesCurrent+
			" WHERE id = $1 AND profile_id = $2 AND document_kind <> 'none'", id, profileID).Scan(&email, &status)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		} else if err != nil {
			return fmt.Errorf("read invoice %s: %w", id, err)
		}
		if email == "" {
			return ErrNoClientEmail
		}
		if status != "open" {
			return ErrClosed
		}
		var wait time.Duration
		if err := tx.QueryRow(ctx, `SELECT coalesce(max(created_at) + make_interval(secs => $3) - now(), interval '0')
			FROM outbox_events WHERE invoice_id = $1 AND kind = $2 AND created_at > now() - make_interval(secs => $3)`,
			id, outbox.Sent, SendEvery.Seconds()).Scan(&wait); err != nil {
			return fmt.Errorf("read invoice %s last send: %w", id, err)
		}
		if wait > 0 {
			return &TooSoonError{Wait: wait}
		}
		left, wait, err := outbox.ClientEmailsLeft(ctx, tx, profileID)
		if err != nil {
			return err
		} else if left == 0 {
			return &TooSoonError{Wait: wait}
		}
		if wait := allow(); wait > 0 {
			return &TooSoonError{Wait: wait}
		}
		queued = true
		return outbox.QueueSend(ctx, tx, id, key, history.Owner)
	})
	if err != nil {
		return Invoice{}, false, err
	}
	inv, err = s.GetOfProfile(ctx, profileID, id)
	return inv, queued, err
}

func readEmailsFor(ctx context.Context, db paymentReader, ids []string) (sends, reminders map[string][]Send, err error) {
	rows, err := db.Query(ctx, `SELECT invoice_id, kind, coalesce(payload->>'step', ''), created_at, published_at, failed_at
		FROM outbox_events WHERE invoice_id = ANY($1::text[]) AND kind IN ($2, $3) ORDER BY invoice_id, id`,
		ids, outbox.Sent, outbox.Reminder)
	if err != nil {
		return nil, nil, fmt.Errorf("read invoice emails: %w", err)
	}
	defer rows.Close()
	sends = make(map[string][]Send, len(ids))
	reminders = make(map[string][]Send, len(ids))
	for rows.Next() {
		var id, kind, step string
		var requested time.Time
		var sent, failed *time.Time
		if err := rows.Scan(&id, &kind, &step, &requested, &sent, &failed); err != nil {
			return nil, nil, fmt.Errorf("read invoice emails: %w", err)
		}
		out := Send{Step: step, RequestedAt: requested.UTC()}
		if sent != nil {
			out.SentAt = sent.UTC()
		}
		if failed != nil {
			out.FailedAt = failed.UTC()
		}
		if kind == outbox.Sent {
			sends[id] = append(sends[id], out)
		} else {
			reminders[id] = append(reminders[id], out)
		}
	}
	return sends, reminders, rows.Err()
}
