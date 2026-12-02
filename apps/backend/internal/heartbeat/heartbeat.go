// Package heartbeat records that a service finished a round, so GET /v1/status can tell it runs (R-262).
package heartbeat

import (
	"context"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// The services that beat; payment detection is read from its chain cursors instead.
const (
	Signer   = "signer"
	Webhooks = "webhooks"
	Email    = "email"
)

// Every bounds the writes: a status read allows minutes, and a service rounds every few seconds.
const Every = 15 * time.Second

// Heart is one service's; it is not safe for concurrent use.
type Heart struct {
	pool    *pgxpool.Pool
	service string
	last    time.Time
}

func New(pool *pgxpool.Pool, service string) *Heart {
	return &Heart{pool: pool, service: service}
}

// Beat records a finished round, at most once per Every. A failed write only logs: the round itself went fine.
func (h *Heart) Beat(ctx context.Context) {
	if time.Since(h.last) < Every {
		return
	}
	if _, err := h.pool.Exec(ctx, `INSERT INTO service_heartbeats (service, seen_at) VALUES ($1, now())
		ON CONFLICT (service) DO UPDATE SET seen_at = excluded.seen_at`, h.service); err != nil {
		if ctx.Err() == nil {
			slog.Warn("record heartbeat", "service", h.service, "err", err)
		}
		return
	}
	h.last = time.Now()
}

// Off clears a service's beat when this deployment doesn't run it, so its last beat never ages into an outage.
func Off(ctx context.Context, pool *pgxpool.Pool, service string) {
	if _, err := pool.Exec(ctx, "DELETE FROM service_heartbeats WHERE service = $1", service); err != nil &&
		ctx.Err() == nil {
		slog.Warn("clear heartbeat", "service", service, "err", err)
	}
}
