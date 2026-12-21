package webhook

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/outbound"
	"github.com/forwend/forwend/apps/backend/internal/outbox"
	"github.com/jackc/pgx/v5"
)

// Retries are the waits before each later attempt, about 3 days in all.
var Retries = []time.Duration{5 * time.Second, 5 * time.Minute, 30 * time.Minute, 2 * time.Hour, 5 * time.Hour,
	10 * time.Hour, 10 * time.Hour, 10 * time.Hour, 10 * time.Hour, 10 * time.Hour, 10 * time.Hour}

// Why Forwend turns an endpoint off.
const (
	Gone    = "gone"    // it answered 410
	Failing = "failing" // a delivery failed its last attempt
)

const (
	Batch = 16
	// A process that stops mid-attempt leaves its delivery to be sent again after the lease.
	lease = time.Minute
)

type Body func(ctx context.Context, e Event) ([]byte, error)

type delivery struct {
	endpointID, eventID, profileID, url, body string
	attempts                                  int
	leasedUntil                               time.Time // DB clock_timestamp() CAS token
	localUntil                                time.Time // local wall-clock expiry, immune to DB clock skew
	updatedAt                                 time.Time // as claimed; a resend changes it
}

func (s *Service) Deliver(ctx context.Context, client *http.Client, body Body) error {
	if s.key == nil {
		return nil
	}
	errs := make([]error, Batch)
	var wg sync.WaitGroup
	for i := range Batch {
		d, err := s.claim(ctx)
		if err != nil {
			errs[i] = err
			break
		}
		if d == nil {
			break
		}
		wg.Go(func() { errs[i] = s.attempt(ctx, client, body, *d) })
	}
	wg.Wait()
	return errors.Join(errs...)
}

func (s *Service) attempt(ctx context.Context, client *http.Client, body Body, d delivery) error {
	// A failure before the request is an attempt too, so it can't hold the queue for good; it is recorded past this
	// attempt's deadline (and survives shutdown cancellation) so outcomes and retries are never lost.
	record := func(code int, failure string, took time.Duration) error {
		saveCtx, saveCancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer saveCancel()
		return s.record(saveCtx, d, code, failure, took)
	}
	unsent := func(err error) error {
		return errors.Join(err, record(0, notPrepared, 0))
	}
	// Body construction and network I/O must end before another sender can reclaim the lease.
	until := d.localUntil
	if until.IsZero() {
		until = d.leasedUntil
	}
	ctx, cancel := context.WithDeadline(ctx, until.Add(-AttemptTimeout))
	defer cancel()
	// Secrets first: build the body only when it can be sent.
	secrets, err := s.secrets(ctx, s.pool, d.profileID, d.endpointID)
	if err != nil {
		return unsent(fmt.Errorf("read endpoint %s secrets: %w", d.endpointID, err))
	}
	if d.body == "" {
		e, err := s.Event(ctx, d.eventID)
		if err != nil {
			return unsent(err)
		}
		var b []byte
		if e.Type == Test {
			b, err = json.Marshal(struct {
				ID        string   `json:"id"`
				Type      string   `json:"type"`
				Livemode  bool     `json:"livemode"`
				Timestamp string   `json:"timestamp"`
				Data      struct{} `json:"data"`
			}{ID: e.ID, Type: e.Type, Livemode: e.Livemode, Timestamp: e.CreatedAt.UTC().Format(time.RFC3339)})
		} else {
			b, err = body(ctx, e)
		}
		if err != nil {
			return unsent(fmt.Errorf("build webhook event %s: %w", d.eventID, err))
		}
		// Another round may have built it first: every attempt sends the first body.
		if err := s.pool.QueryRow(ctx, `UPDATE webhook_deliveries SET body = coalesce(body, $3)
			WHERE endpoint_id = $1 AND event_id = $2 RETURNING body`, d.endpointID, d.eventID, string(b)).
			Scan(&d.body); err != nil {
			return unsent(fmt.Errorf("keep webhook event %s body: %w", d.eventID, err))
		}
	}
	texts := make([]string, len(secrets))
	for i, sec := range secrets {
		texts[i] = sec.Text
	}
	start := time.Now()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, d.url, bytes.NewReader([]byte(d.body)))
	if err != nil {
		return unsent(fmt.Errorf("webhook request for endpoint %s: %w", d.endpointID, err))
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "Forwend-Webhooks/1")
	req.Header.Set("webhook-id", d.eventID)
	req.Header.Set("webhook-timestamp", strconv.FormatInt(start.Unix(), 10))
	req.Header.Set("webhook-signature", sign(texts, d.eventID, start.Unix(), []byte(d.body)))
	code, failure := 0, ""
	resp, err := client.Do(req)
	if err != nil {
		failure = reason(err)
	} else {
		code = resp.StatusCode
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 64<<10)) // lets the connection be used again
		resp.Body.Close()
		if code >= 300 && code < 400 {
			failure = "redirects are not followed"
		}
	}
	return record(code, failure, time.Since(start))
}

// reason is an attempt's error without the URL, which may hold the receiver's own token, or our own addresses.
func reason(err error) string {
	var u *url.Error
	var dns *net.DNSError
	var op *net.OpError
	switch {
	case errors.Is(err, outbound.ErrNotPublic):
		return outbound.ErrNotPublic.Error()
	case errors.As(err, &u) && u.Timeout():
		return "timeout"
	case errors.As(err, &dns):
		// dns.Err may hold the addresses of the socket the lookup used.
		err = errors.New("lookup " + dns.Name + ": failed")
		if dns.IsNotFound {
			err = errors.New("lookup " + dns.Name + ": no such host")
		}
	case errors.As(err, &op):
		for errors.As(err, &op) { // a broken write nests one in another, each with the addresses
			err = op.Err
		}
	case errors.As(err, &u):
		err = u.Err
	}
	text := err.Error()
	if len(text) > 300 {
		// A cut through a character would leave bytes Postgres refuses, and the attempt would go unlogged.
		text = strings.ToValidUTF8(text[:300], "")
	}
	return text
}

// notPrepared fails on the schedule but never turns the endpoint off: the endpoint isn't to blame.
const notPrepared = "not sent: Forwend could not prepare the request"

// record logs the attempt and, unless resent meanwhile, moves the delivery on or turns the endpoint off.
func (s *Service) record(ctx context.Context, d delivery, code int, failure string, took time.Duration) error {
	n := d.attempts + 1
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO webhook_attempts (endpoint_id, event_id, status_code, error, duration_ms)
			VALUES ($1, $2, nullif($3, 0), nullif($4, ''), $5)`, d.endpointID, d.eventID, code, failure,
			took.Milliseconds()); err != nil {
			return fmt.Errorf("log webhook attempt: %w", err)
		}
		status, next, off := "pending", time.Duration(0), ""
		switch {
		case code >= 200 && code < 300:
			status = "succeeded"
		case code == http.StatusGone:
			status, off = "failed", Gone
		case n > len(Retries) && failure == notPrepared:
			status = "failed"
		case n > len(Retries):
			status, off = "failed", Failing
		default:
			next = Retries[n-1]
		}
		if status != "succeeded" {
			slog.Warn("webhook attempt failed", "endpoint", d.endpointID, "event", d.eventID, "attempt", n,
				"status", code, "err", failure)
		}
		tag, err := tx.Exec(ctx, `UPDATE webhook_deliveries SET status = $3, attempts = $4,
			    next_attempt_at = now() + $5 * interval '1 millisecond', updated_at = now(), leased_until = NULL
			WHERE endpoint_id = $1 AND event_id = $2 AND updated_at = $6 AND leased_until = $7`, d.endpointID, d.eventID, status, n,
			next.Milliseconds(), d.updatedAt, d.leasedUntil)
		if err != nil {
			return fmt.Errorf("record webhook delivery: %w", err)
		}
		if tag.RowsAffected() == 0 {
			if _, err := tx.Exec(ctx, `UPDATE webhook_deliveries SET leased_until = NULL
				WHERE endpoint_id = $1 AND event_id = $2 AND leased_until = $3`, d.endpointID, d.eventID, d.leasedUntil); err != nil {
				return err
			}
			return nil
		}
		if off == "" {
			return nil
		}
		payload, _ := json.Marshal(outbox.Payload{Reason: off})
		_, err = tx.Exec(ctx, `WITH w AS (UPDATE webhook_endpoints SET enabled = false, updated_at = now()
			    WHERE id = $1 AND enabled RETURNING id)
			INSERT INTO outbox_events (kind, endpoint_id, payload) SELECT $2, id, $3 FROM w`,
			d.endpointID, outbox.WebhookDisabled, payload)
		if err != nil {
			return fmt.Errorf("turn endpoint %s off: %w", d.endpointID, err)
		}
		return nil
	})
}
