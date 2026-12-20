package chain

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	budgetLeaseWindow = 0.5 // seconds of rate leased per Postgres write
	budgetLeaseMax    = 4000
)

// Budget shares weighted pacing across processes. One ordinary read is 80 units.
type Budget struct {
	db    *pgxpool.Pool
	rate  float64
	share string

	mu     sync.Mutex
	leases map[string]*budgetLease
}

type budgetLease struct {
	nextAt    time.Time
	end       time.Time
	burst     float64
	refilling chan struct{}
}

// Share is a process role's part of each group's rate, so api reads never take what worker and signer need.
type Share struct {
	name string
	part float64
}

var (
	APIShare   = Share{"api", 0.2}
	MoneyShare = Share{"money", 0.8}
)

func NewBudget(ctx context.Context, db *pgxpool.Pool, rate float64, share Share) (*Budget, error) {
	// Ledger reads hold invoice transactions. A separate small pool avoids waiting for a connection they own.
	cfg := db.Config()
	cfg.MaxConns, cfg.MinConns = 2, 0
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("open RPC budget pool: %w", err)
	}
	return &Budget{
		db:     pool,
		rate:   rate * 80 * share.part,
		share:  share.name,
		leases: map[string]*budgetLease{},
	}, nil
}

func (b *Budget) Close() { b.db.Close() }

type budgetError struct{ error }

func (e budgetError) Unwrap() error { return e.error }

func (b *Budget) wait(ctx context.Context, endpoint string, body []byte) error {
	return b.waitCost(ctx, endpoint, requestCost(body))
}

func (b *Budget) waitCost(ctx context.Context, endpoint string, cost int) error {
	if err := ctx.Err(); err != nil {
		return budgetError{err}
	}
	cost = max(cost, 5)
	dur := max(time.Nanosecond, time.Duration(float64(cost)/b.rate*float64(time.Second)))
	key := budgetKey(b.share + ":" + endpoint)

	for {
		b.mu.Lock()
		l := b.leases[key]
		if l == nil {
			l = &budgetLease{}
			b.leases[key] = l
		}
		now := time.Now()
		start := l.nextAt
		if now.After(start) {
			start = now
		}
		if !start.Add(dur).After(l.end) {
			if deadline, ok := ctx.Deadline(); ok && start.After(deadline) {
				b.mu.Unlock()
				return budgetError{fmt.Errorf("reserve RPC budget: %w", context.DeadlineExceeded)}
			}
			l.nextAt = start.Add(dur)
			b.mu.Unlock()
			if err := sleepUntil(ctx, start); err != nil {
				return budgetError{err}
			}
			return nil
		}
		if wait := l.refilling; wait != nil {
			b.mu.Unlock()
			select {
			case <-wait:
				continue
			case <-ctx.Done():
				return budgetError{fmt.Errorf("reserve RPC budget: %w", ctx.Err())}
			}
		}
		ch := make(chan struct{})
		l.refilling = ch
		// Grow the local lease only while the prior lease was consumed before expiring; idle callers reserve exact cost
		// so low-rate sibling processes (worker and signer on MoneyShare) never wait on unused credit.
		var target float64
		if !l.end.IsZero() && now.Before(l.end) {
			capUnits := min(b.rate*budgetLeaseWindow, float64(budgetLeaseMax))
			if l.burst <= float64(cost) {
				l.burst = min(float64(cost)*2, capUnits)
			} else {
				l.burst = min(l.burst*2, capUnits)
			}
			target = l.burst
		} else {
			l.burst = 0
		}
		b.mu.Unlock()

		remaining := 300.0
		if deadline, ok := ctx.Deadline(); ok {
			remaining = max(0, time.Until(deadline).Seconds())
		}
		lease := b.leaseUnits(cost, target, remaining)
		leaseSeconds := float64(lease) / b.rate
		calledAt := time.Now()
		var delay float64
		err := b.db.QueryRow(ctx, `INSERT INTO rpc_budgets (bucket, next_at)
			VALUES ($1, clock_timestamp() + $2 * interval '1 second')
			ON CONFLICT (bucket) DO UPDATE
			SET next_at = greatest(rpc_budgets.next_at, clock_timestamp()) + $2 * interval '1 second'
			WHERE rpc_budgets.next_at <= clock_timestamp() + $3 * interval '1 second'
			RETURNING greatest(0, extract(epoch FROM next_at - $2 * interval '1 second' - clock_timestamp()))::float8`,
			key, leaseSeconds, remaining).Scan(&delay)
		returnedAt := time.Now()
		if errors.Is(err, pgx.ErrNoRows) {
			err = context.DeadlineExceeded
		}

		b.mu.Lock()
		l.refilling = nil
		close(ch)
		if err != nil {
			b.mu.Unlock()
			return budgetError{fmt.Errorf("reserve RPC budget: %w", err)}
		}
		delayDur := time.Duration(delay * float64(time.Second))
		slotStart := returnedAt.Add(delayDur)
		leaseDur := time.Duration(leaseSeconds * float64(time.Second))
		l.nextAt = slotStart.Add(dur)
		// Anchor lease end to calledAt so local pacing never outlives the window Postgres reserved.
		l.end = calledAt.Add(delayDur + leaseDur)
		b.mu.Unlock()

		if err := sleepUntil(ctx, slotStart); err != nil {
			return budgetError{err}
		}
		return nil
	}
}

func (b *Budget) leaseUnits(cost int, target, remaining float64) int {
	chunk := target
	if capByDeadline := b.rate * remaining * budgetLeaseWindow; capByDeadline < chunk {
		chunk = capByDeadline
	}
	return max(cost, int(chunk))
}

func budgetKey(endpoint string) string {
	hash := sha256.Sum256([]byte(endpoint))
	return hex.EncodeToString(hash[:])
}

func methodCost(method string) int {
	switch method {
	case "eth_chainId":
		return 5
	case "eth_getLogs":
		return 255
	case "eth_getBlockReceipts":
		return 1000
	case "eth_estimateGas":
		return 300
	default:
		return 80
	}
}

func requestCost(body []byte) int {
	type req struct {
		Method string `json:"method"`
	}
	var calls []req
	if json.Unmarshal(body, &calls) != nil {
		var one req
		_ = json.Unmarshal(body, &one)
		calls = []req{one}
	}
	cost := 0
	for _, c := range calls {
		cost += methodCost(c.Method)
	}
	return max(cost, 5)
}
