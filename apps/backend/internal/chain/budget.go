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

// Budget shares weighted pacing across processes. One ordinary read is 80 units.
type Budget struct {
	db    *pgxpool.Pool
	rate  float64
	share string

	mu   sync.Mutex
	free map[string]time.Time // per group: when this process's last reservation ends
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
	return &Budget{db: pool, rate: rate * 80 * share.part, share: share.name, free: map[string]time.Time{}}, nil
}

func (b *Budget) Close() { b.db.Close() }

// answerTime is what a slot must leave before the caller's deadline: a later one has no time to be sent and answered.
const answerTime = time.Second

// errBudgetFull: the group has no slot in time; another group may.
var errBudgetFull = fmt.Errorf("no slot in time: %w", context.DeadlineExceeded)

type budgetError struct{ error }

func (e budgetError) Unwrap() error { return e.error }

func (b *Budget) wait(ctx context.Context, group string, body []byte) error {
	return b.waitCost(ctx, group, requestCost(body))
}

// waitCost reserves exactly cost: reserving ahead leaves units no call uses, and every other caller waits behind them.
func (b *Budget) waitCost(ctx context.Context, group string, cost int) error {
	remaining := 300.0
	if deadline, ok := ctx.Deadline(); ok {
		remaining = max(0, (time.Until(deadline) - answerTime).Seconds())
	}
	seconds := float64(cost) / b.rate
	var delay float64
	err := b.db.QueryRow(ctx, `INSERT INTO rpc_budgets (bucket, next_at)
		VALUES ($1, clock_timestamp() + $2 * interval '1 second')
		ON CONFLICT (bucket) DO UPDATE
		SET next_at = greatest(rpc_budgets.next_at, clock_timestamp()) + $2 * interval '1 second'
		WHERE rpc_budgets.next_at <= clock_timestamp() + $3 * interval '1 second'
		RETURNING greatest(0, extract(epoch FROM next_at - $2 * interval '1 second' - clock_timestamp()))::float8`,
		budgetKey(b.share+":"+group), seconds, remaining).Scan(&delay)
	if errors.Is(err, pgx.ErrNoRows) {
		err = errBudgetFull
	}
	if err != nil {
		return budgetError{fmt.Errorf("reserve RPC budget: %w", err)}
	}
	start := time.Now().Add(time.Duration(delay * float64(time.Second)))
	b.mu.Lock()
	b.free[group] = start.Add(time.Duration(seconds * float64(time.Second)))
	b.mu.Unlock()
	if err := sleepUntil(ctx, start); err != nil {
		return budgetError{err}
	}
	return nil
}

// queue is how long a new request to group would wait behind this process's own reservations.
func (b *Budget) queue(group string, now time.Time) time.Duration {
	if b == nil {
		return 0
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	return max(0, b.free[group].Sub(now))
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
