// Package notify sends each outbox event's email under one Resend Idempotency-Key, and logs no address or body.
package notify

import (
	"cmp"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"sync"
	"sync/atomic"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/config"
	"github.com/forwend/forwend/apps/backend/internal/email"
	"github.com/forwend/forwend/apps/backend/internal/history"
	"github.com/forwend/forwend/apps/backend/internal/outbox"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// With Backoff, MaxAttempts ends within a few hours, inside Resend's 24-hour idempotency window.
const MaxAttempts = 10

// Batch caps one call, so a backlog never holds up the worker's chain rounds.
const Batch = 20

const (
	// workers bounds concurrent Resend HTTP calls per round.
	workers = 4
	// lease keeps a claimed event from being sent twice while no DB transaction is held across Resend I/O.
	lease = 2 * time.Minute
	// sendLeaseMargin leaves one full Resend timeout (20 s) plus time to save before leased_until expires.
	sendLeaseMargin = 25 * time.Second
	// sendLeaseBuffer ends each Send deadline before leased_until so SetPayerEmail stays mutually exclusive.
	sendLeaseBuffer = 5 * time.Second
	// saveTimeout bounds post-Send persistence and lease releases after caller cancellation on shutdown.
	saveTimeout = 5 * time.Second
)

func Backoff(n int) time.Duration {
	return min(time.Minute<<min(n-1, 6), time.Hour)
}

func Deliver(ctx context.Context, pool *pgxpool.Pool, sender email.Sender, site Site) error {
	claimed, err := claimBatch(ctx, pool)
	if err != nil || len(claimed) == 0 {
		return err
	}
	// Group by subject so different invoices/users send concurrently while one subject keeps its FIFO order.
	laneIdx := make(map[string]int, len(claimed))
	var lanes [][]claimedEvent
	for _, c := range claimed {
		key := laneKey(c.event)
		if idx, ok := laneIdx[key]; ok {
			lanes[idx] = append(lanes[idx], c)
		} else {
			laneIdx[key] = len(lanes)
			lanes = append(lanes, []claimedEvent{c})
		}
	}

	sem := make(chan struct{}, min(workers, len(lanes)))
	errs := make([]error, len(lanes))
	var (
		wg          sync.WaitGroup
		stopped     atomic.Bool
		unmu        sync.Mutex
		unattempted []int64
	)
	addUnattempted := func(items []claimedEvent) {
		if len(items) == 0 {
			return
		}
		unmu.Lock()
		for _, it := range items {
			unattempted = append(unattempted, it.id)
		}
		unmu.Unlock()
	}

	for i, lane := range lanes {
		if stopped.Load() || ctx.Err() != nil {
			addUnattempted(lane)
			continue
		}
		sem <- struct{}{}
		wg.Go(func() {
			defer func() { <-sem }()
			for j, c := range lane {
				if stopped.Load() || ctx.Err() != nil {
					addUnattempted(lane[j:])
					return
				}
				outcome, err := deliverClaimed(ctx, pool, sender, site, c)
				if err != nil {
					errs[i] = err
					stopped.Store(true)
					addUnattempted(lane[j+1:])
					return
				}
				switch outcome {
				case outcomeUnattempted:
					stopped.Store(true)
					addUnattempted(lane[j:])
					return
				case outcomeStop:
					stopped.Store(true)
					addUnattempted(lane[j+1:])
					return
				}
			}
		})
	}
	wg.Wait()

	if len(unattempted) > 0 {
		saveCtx, saveCancel := context.WithTimeout(context.WithoutCancel(ctx), saveTimeout)
		_, err := pool.Exec(saveCtx, `UPDATE outbox_events SET leased_until = NULL
			WHERE id = ANY($1) AND published_at IS NULL AND failed_at IS NULL AND leased_until = $2`,
			unattempted, claimed[0].leasedUntil)
		saveCancel()
		if err != nil {
			errs = append(errs, fmt.Errorf("release unattempted email leases: %w", err))
		}
	}
	return errors.Join(errs...)
}

// FromConfig's sender is nil without a Resend key.
func FromConfig(c config.Email) (email.Sender, Site) {
	site := Site{WebURL: c.PublicWebURL, PostalAddress: c.PostalAddress, Support: c.Support}
	if c.ResendKey == "" {
		return nil, site
	}
	r := email.NewResend(c.ResendKey, c.From)
	if c.ResendURL != "" {
		r.URL = c.ResendURL
	}
	return r, site
}

// dropToken removes an invite's link token once its email is done; only its hash stays.
const dropToken = "payload = payload - 'token'"

// event is an outbox row; the ids it isn't about are "" or 0.
type event struct {
	id                                         int64
	kind, invoice, user, job, invite, endpoint string
	transfer                                   int64
	payload                                    outbox.Payload
	attempts                                   int
}

type claimedEvent struct {
	event
	rawPayload    []byte
	nextAttemptAt time.Time
	leasedUntil   time.Time
}

func laneKey(e event) string {
	switch {
	case e.invoice != "":
		return "i:" + e.invoice
	case e.user != "":
		return "u:" + e.user
	case e.job != "":
		return "j:" + e.job
	case e.invite != "":
		return "v:" + e.invite
	case e.endpoint != "":
		return "e:" + e.endpoint
	case e.transfer != 0:
		return fmt.Sprintf("t:%d", e.transfer)
	default:
		return fmt.Sprintf("id:%d", e.id)
	}
}

// claimBatch leases up to Batch due events in a short transaction and commits before any HTTP I/O.
func claimBatch(ctx context.Context, pool *pgxpool.Pool) ([]claimedEvent, error) {
	var claimed []claimedEvent
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `WITH due AS (
			SELECT id FROM outbox_events
			WHERE published_at IS NULL AND failed_at IS NULL AND next_attempt_at <= now()
			  AND (leased_until IS NULL OR leased_until <= now())
			ORDER BY next_attempt_at, id LIMIT $1 FOR UPDATE SKIP LOCKED
		), ts AS (
			SELECT clock_timestamp() + $2 * interval '1 second' AS until
		)
		UPDATE outbox_events e SET leased_until = ts.until
		FROM due, ts WHERE e.id = due.id
		RETURNING e.id, e.kind, coalesce(e.invoice_id, ''), coalesce(e.user_id::text, ''),
		    coalesce(e.job_id::text, ''), coalesce(e.invite_id::text, ''), coalesce(e.endpoint_id::text, ''),
		    coalesce(e.wallet_transfer_id, 0), e.payload, e.attempts, e.next_attempt_at, e.leased_until`,
			Batch, int64(lease.Seconds()))
		if err != nil {
			return fmt.Errorf("claim email events: %w", err)
		}
		claimed, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (claimedEvent, error) {
			var c claimedEvent
			err := row.Scan(&c.id, &c.kind, &c.invoice, &c.user, &c.job, &c.invite,
				&c.endpoint, &c.transfer, &c.rawPayload, &c.attempts, &c.nextAttemptAt, &c.leasedUntil)
			return c, err
		})
		if err != nil {
			return fmt.Errorf("claim email events: %w", err)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	slices.SortFunc(claimed, func(a, b claimedEvent) int {
		return cmp.Or(a.nextAttemptAt.Compare(b.nextAttemptAt), cmp.Compare(a.id, b.id))
	})
	return claimed, nil
}

type sendOutcome uint8

const (
	outcomeContinue sendOutcome = iota
	outcomeStop
	outcomeUnattempted
)

// deliverClaimed sends one leased event outside any DB transaction.
func deliverClaimed(ctx context.Context, pool *pgxpool.Pool, sender email.Sender, site Site, c claimedEvent) (sendOutcome, error) {
	switch c.kind {
	case outbox.Welcome, outbox.WalletOutflow, outbox.SettleWaiting:
		// These read no payload, so a bad one must not stop their email.
	default:
		if err := json.Unmarshal(c.rawPayload, &c.payload); err != nil {
			return outcomeContinue, recordFailure(ctx, pool, c.event, c.leasedUntil, fmt.Errorf("read email event %d: %w", c.id, err))
		}
	}
	v, to, on, scope, err := read(ctx, pool, c.event, site.WebURL)
	if err != nil {
		if ctx.Err() != nil {
			return outcomeUnattempted, nil
		}
		return outcomeContinue, recordFailure(ctx, pool, c.event, c.leasedUntil, fmt.Errorf("read email event %d: %w", c.id, err))
	}
	if !on || to == nil || *to == "" {
		if _, err := pool.Exec(ctx, `UPDATE outbox_events SET published_at = now(), leased_until = NULL, `+dropToken+`
			WHERE id = $1 AND published_at IS NULL AND failed_at IS NULL AND leased_until = $2`,
			c.id, c.leasedUntil); err != nil {
			if ctx.Err() != nil {
				return outcomeUnattempted, nil
			}
			return outcomeStop, fmt.Errorf("skip email event %d: %w", c.id, err)
		}
		return outcomeContinue, nil
	}
	m, err := message(site, v)
	if err != nil {
		return outcomeContinue, recordFailure(ctx, pool, c.event, c.leasedUntil, fmt.Errorf("render email event %d: %w", c.id, err))
	}
	m.To = *to
	// The key holds the subject's id, since event ids restart in another database on the same Resend team, and a
	// hash of the address and message, since Resend refuses a seen key with another body.
	sum := sha256.Sum256(fmt.Appendf(nil, "%q|%q|%q|%q|%q|%q", m.To, m.Subject, m.Text, m.HTML, m.ReplyTo, m.Unsubscribe))
	m.Key = fmt.Sprintf("forwend-%s-%d-%x", scope, c.id, sum[:8])
	if time.Until(c.leasedUntil) <= sendLeaseMargin {
		return outcomeUnattempted, nil
	}
	sendCtx, cancel := context.WithDeadline(ctx, c.leasedUntil.Add(-sendLeaseBuffer))
	sent := sender.Send(sendCtx, m)
	cancel()
	if sent != nil {
		if ctx.Err() != nil {
			return outcomeUnattempted, nil
		}
		// Any failure other than a refusal stops the round, so a hanging Resend can't hold up the chain rounds.
		if errors.Is(sent, email.ErrRefused) {
			return outcomeContinue, recordFailure(ctx, pool, c.event, c.leasedUntil, sent)
		}
		return outcomeStop, recordFailure(ctx, pool, c.event, c.leasedUntil, sent)
	}
	saveCtx, saveCancel := context.WithTimeout(context.WithoutCancel(ctx), saveTimeout)
	err = recordSent(saveCtx, pool, c.event, c.leasedUntil)
	saveCancel()
	if err != nil {
		return outcomeStop, err
	}
	return outcomeContinue, nil
}

func recordSent(ctx context.Context, pool *pgxpool.Pool, e event, leasedUntil time.Time) error {
	if _, hasHistory := emailed[e.kind]; !hasHistory {
		if _, err := pool.Exec(ctx, `UPDATE outbox_events SET attempts = attempts + 1, published_at = now(),
			leased_until = NULL, `+dropToken+`
			WHERE id = $1 AND published_at IS NULL AND failed_at IS NULL AND leased_until = $2`,
			e.id, leasedUntil); err != nil {
			return fmt.Errorf("record email event %d: %w", e.id, err)
		}
		return nil
	}
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE outbox_events SET attempts = attempts + 1, published_at = now(),
			leased_until = NULL, `+dropToken+`
			WHERE id = $1 AND published_at IS NULL AND failed_at IS NULL AND leased_until = $2`,
			e.id, leasedUntil)
		if err != nil {
			return fmt.Errorf("record email event %d: %w", e.id, err)
		}
		if tag.RowsAffected() == 0 {
			return nil
		}
		return addHistory(ctx, tx, e, false)
	})
}

// recordFailure counts a try with Backoff and gives up after MaxAttempts.
func recordFailure(ctx context.Context, pool *pgxpool.Pool, e event, leasedUntil time.Time, cause error) error {
	attempts := e.attempts + 1
	if attempts < MaxAttempts {
		slog.Warn("email failed; trying again later", "event", e.id, "kind", e.kind, "attempt", attempts, "err", cause)
		if _, err := pool.Exec(ctx, `UPDATE outbox_events SET attempts = $2, next_attempt_at = now() + $3,
			leased_until = NULL
			WHERE id = $1 AND published_at IS NULL AND failed_at IS NULL AND leased_until = $4`,
			e.id, attempts, Backoff(attempts), leasedUntil); err != nil {
			return fmt.Errorf("record email event %d failure: %w", e.id, err)
		}
		return nil
	}
	slog.Error("email given up", "event", e.id, "kind", e.kind, "attempts", attempts, "err", cause)
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE outbox_events SET attempts = $2, failed_at = now(),
			leased_until = NULL, `+dropToken+`
			WHERE id = $1 AND published_at IS NULL AND failed_at IS NULL AND leased_until = $3`,
			e.id, attempts, leasedUntil)
		if err != nil {
			return fmt.Errorf("record email event %d failure: %w", e.id, err)
		}
		if tag.RowsAffected() == 0 {
			return nil
		}
		return addHistory(ctx, tx, e, true)
	})
}

var emailed = map[string]struct{ sent, failed string }{
	outbox.Sent:     {history.InvoiceEmailed, history.InvoiceEmailFailed},
	outbox.Reminder: {history.ReminderEmailed, history.ReminderEmailFailed},
	outbox.Receipt:  {history.ReceiptEmailed, history.ReceiptEmailFailed},
}

func addHistory(ctx context.Context, tx pgx.Tx, e event, failed bool) error {
	h, ok := emailed[e.kind]
	if !ok {
		return nil
	}
	k := h.sent
	if failed {
		k = h.failed
	}
	return history.Add(ctx, tx, e.invoice, k, cmp.Or(e.payload.By, history.System), history.Data{Step: e.payload.Step})
}
