// Package worker runs the worker's rounds: per enabled chain, the watcher's scan, then the ledger.
package worker

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"time"

	"github.com/ethereum/go-ethereum/ethclient"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/forwend/forwend/apps/backend/internal/ledger"
	"github.com/forwend/forwend/apps/backend/internal/watcher"
	"github.com/jackc/pgx/v5/pgxpool"
)

const RescanTimeout = 30 * time.Second

const RoundTimeout = 2 * time.Minute

// LockKey is the worker's advisory lock: two workers would race on the chain cursors.
const LockKey int64 = 0x666f7277656e6401 // "forwend" 1

type chainState struct {
	rpcs           chain.RPCs
	watch, history *watcher.Chain
	client         *ethclient.Client
}

type Worker struct {
	pool       *pgxpool.Pool
	specs      map[uint64]chain.Spec
	rate       float64
	mu         sync.Mutex
	chains     map[uint64]*chainState
	disabled   map[uint64]bool
	borrows    map[uint64]int
	jobs       chain.Jobs
	historical chain.Jobs
	budget     *chain.Budget
	alertedAt  time.Time
}

func New(pool *pgxpool.Pool, specs map[uint64]chain.Spec, rate float64, budget *chain.Budget) *Worker {
	return &Worker{budget: budget, pool: pool, specs: specs, rate: rate, chains: map[uint64]*chainState{},
		disabled: map[uint64]bool{}, borrows: map[uint64]int{}}
}

func (w *Worker) syncDisabledLocked(ids []uint64) map[uint64]bool {
	enabled := make(map[uint64]bool, len(ids))
	for _, id := range ids {
		enabled[id] = true
	}
	for id := range w.specs {
		if enabled[id] {
			delete(w.disabled, id)
		} else {
			w.disabled[id] = true
		}
	}
	return enabled
}

// SyncEnabled initializes disabled chains from the database before background callers borrow clients.
func (w *Worker) SyncEnabled(ctx context.Context) error {
	ids, err := chain.Enabled(ctx, w.pool)
	if err != nil {
		return err
	}
	w.mu.Lock()
	w.syncDisabledLocked(ids)
	w.mu.Unlock()
	return nil
}

// BorrowClient returns the shared RPC client and a release func; Tick defers closing the pool until released.
func (w *Worker) BorrowClient(chainID uint64) (*ethclient.Client, func(), error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.disabled[chainID] {
		return nil, nil, fmt.Errorf("chain %d is disabled", chainID)
	}
	cs, err := w.ensureChainLocked(chainID)
	if err != nil {
		return nil, nil, err
	}
	w.borrows[chainID]++
	var once sync.Once
	release := func() {
		once.Do(func() {
			w.mu.Lock()
			w.borrows[chainID]--
			if w.borrows[chainID] == 0 {
				delete(w.borrows, chainID)
			}
			w.mu.Unlock()
		})
	}
	return cs.client, release, nil
}

var errUnknownChain = errors.New("enabled chain is not in the chain list")

func (w *Worker) ensureChainLocked(id uint64) (*chainState, error) {
	if cs, ok := w.chains[id]; ok {
		return cs, nil
	}
	spec, known := w.specs[id]
	if !known {
		return nil, fmt.Errorf("chain %d: %w", id, errUnknownChain)
	}
	r, err := chain.NewRPCs(spec, w.rate, w.budget)
	if err != nil {
		return nil, err
	}
	cs := &chainState{
		rpcs:    r,
		watch:   watcher.NewChain(w.pool, id, r.Client),
		history: watcher.NewChain(w.pool, id, r.Client),
		client:  ethclient.NewClient(r.Client),
	}
	w.chains[id] = cs
	return cs, nil
}

func (w *Worker) Round(ctx context.Context) {
	w.Tick(ctx)
	w.jobs.Wait()
}

// Tick starts only idle chains; a slow chain keeps its own deadline without delaying the next poll.
func (w *Worker) Tick(ctx context.Context) {
	ids, err := chain.Enabled(ctx, w.pool)
	if err != nil {
		slog.Error("worker round", "err", err)
		return
	}
	if time.Since(w.alertedAt) >= AlertEvery {
		w.alertedAt = time.Now()
		if err := w.alert(ctx); err != nil {
			slog.Error("worker alerts", "err", err)
		}
	}
	w.mu.Lock()
	enabled := w.syncDisabledLocked(ids)
	var toClose []chain.RPCs
	for id, cs := range w.chains {
		if !enabled[id] {
			w.disabled[id] = true
			w.jobs.Cancel(id)
			w.historical.Cancel(id)
			if w.jobs.Idle(id) && w.historical.Idle(id) && w.borrows[id] == 0 {
				toClose = append(toClose, cs.rpcs)
				delete(w.chains, id)
			}
		}
	}
	w.mu.Unlock()
	for _, r := range toClose {
		r.Close()
	}
	for _, id := range ids {
		if !w.jobs.Idle(id) {
			continue
		}
		w.mu.Lock()
		delete(w.disabled, id)
		cs, err := w.ensureChainLocked(id)
		w.mu.Unlock()
		if errors.Is(err, errUnknownChain) {
			slog.Error("enabled chain is not in the chain list", "chain", id)
			continue
		}
		if err != nil {
			slog.Error("pick RPCs", "chain", id, "err", chain.Redact(err))
			continue
		}
		w.jobs.Start(ctx, id, func(ctx context.Context) {
			book := ledger.NewChainService(w.pool, id, cs.client)
			// A hanging RPC must not stop the other chains.
			chainCtx, cancel := context.WithTimeout(ctx, RoundTimeout)
			// Recorded money is booked even when this round's scan failed: it only adds rows below its own cursor.
			err := errors.Join(cs.watch.ScanNew(chainCtx), book.ProcessChain(chainCtx, id))
			cancel()
			if err != nil {
				slog.Error("worker round", "chain", id, "err", chain.Redact(err))
			}
		})
		w.historical.Start(ctx, id, func(ctx context.Context) {
			rescanCtx, cancelRescan := context.WithTimeout(ctx, RescanTimeout)
			if rescanErr := cs.history.Rescans(rescanCtx); rescanErr != nil {
				slog.Error("worker rescans", "chain", id, "err", chain.Redact(rescanErr))
			}
			cancelRescan()
			recoveryCtx, cancelRecovery := context.WithTimeout(ctx, 10*time.Second)
			if recoveryErr := cs.history.Recover(recoveryCtx); recoveryErr != nil {
				slog.Error("worker recovery", "chain", id, "err", chain.Redact(recoveryErr))
			}
			cancelRecovery()
		})
	}
}

func (w *Worker) Close() {
	w.jobs.Close()
	w.historical.Close()
	w.mu.Lock()
	defer w.mu.Unlock()
	for id, cs := range w.chains {
		cs.rpcs.Close()
		delete(w.chains, id)
	}
}
