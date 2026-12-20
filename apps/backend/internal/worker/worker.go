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

type Worker struct {
	pool            *pgxpool.Pool
	specs           map[uint64]chain.Spec
	rate            float64
	mu              sync.Mutex
	rpcs            map[uint64]chain.RPCs
	watchers        map[uint64]*watcher.Chain
	historyWatchers map[uint64]*watcher.Chain
	balances        map[uint64]*ethclient.Client
	disabled        map[uint64]bool
	borrows         map[uint64]int
	jobs            chain.Jobs
	historical      chain.Jobs
	budget          *chain.Budget
	alertedAt       time.Time
}

func New(pool *pgxpool.Pool, specs map[uint64]chain.Spec, rate float64, budget *chain.Budget) *Worker {
	return &Worker{budget: budget, pool: pool, specs: specs, rate: rate, rpcs: map[uint64]chain.RPCs{},
		watchers: map[uint64]*watcher.Chain{}, historyWatchers: map[uint64]*watcher.Chain{},
		balances: map[uint64]*ethclient.Client{}, disabled: map[uint64]bool{}, borrows: map[uint64]int{}}
}

// SyncEnabled initializes disabled chains from the database before background callers borrow clients.
func (w *Worker) SyncEnabled(ctx context.Context) error {
	ids, err := chain.Enabled(ctx, w.pool)
	if err != nil {
		return err
	}
	enabled := map[uint64]bool{}
	for _, id := range ids {
		enabled[id] = true
	}
	w.mu.Lock()
	for id := range w.specs {
		if enabled[id] {
			delete(w.disabled, id)
		} else {
			w.disabled[id] = true
		}
	}
	w.mu.Unlock()
	return nil
}

// Client returns the worker's shared RPC client for chainID, initializing its pool once if needed.
func (w *Worker) Client(chainID uint64) (*ethclient.Client, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.disabled[chainID] {
		return nil, fmt.Errorf("chain %d is disabled", chainID)
	}
	_, _, client, err := w.ensureChainLocked(chainID)
	return client, err
}

// BorrowClient returns the shared RPC client and a release func; Tick defers closing the pool until released.
func (w *Worker) BorrowClient(chainID uint64) (*ethclient.Client, func(), error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.disabled[chainID] {
		return nil, nil, fmt.Errorf("chain %d is disabled", chainID)
	}
	_, _, client, err := w.ensureChainLocked(chainID)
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
	return client, release, nil
}

var errUnknownChain = errors.New("enabled chain is not in the chain list")

func (w *Worker) ensureChainLocked(id uint64) (*watcher.Chain, *watcher.Chain, *ethclient.Client, error) {
	if watch, ok := w.watchers[id]; ok {
		return watch, w.historyWatchers[id], w.balances[id], nil
	}
	spec, known := w.specs[id]
	if !known {
		return nil, nil, nil, fmt.Errorf("chain %d: %w", id, errUnknownChain)
	}
	r, err := chain.NewRPCs(spec, w.rate, w.budget)
	if err != nil {
		return nil, nil, nil, err
	}
	watch := watcher.NewChain(w.pool, id, r.Client)
	historyWatch := watcher.NewChain(w.pool, id, r.Client)
	client := ethclient.NewClient(r.Client)
	w.rpcs[id], w.watchers[id], w.historyWatchers[id], w.balances[id] = r, watch, historyWatch, client
	return watch, historyWatch, client, nil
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
	enabled := map[uint64]bool{}
	for _, id := range ids {
		enabled[id] = true
	}
	w.mu.Lock()
	var toClose []chain.RPCs
	for id := range w.specs {
		if enabled[id] {
			delete(w.disabled, id)
		} else {
			w.disabled[id] = true
		}
	}
	for id, r := range w.rpcs {
		if !enabled[id] {
			w.disabled[id] = true
			w.jobs.Cancel(id)
			w.historical.Cancel(id)
			if w.jobs.Idle(id) && w.historical.Idle(id) && w.borrows[id] == 0 {
				toClose = append(toClose, r)
				delete(w.rpcs, id)
				delete(w.watchers, id)
				delete(w.historyWatchers, id)
				delete(w.balances, id)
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
		watch, historyWatch, client, err := w.ensureChainLocked(id)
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
			book := ledger.NewService(w.pool, ledger.BalanceSnapshot(w.pool, client),
				ledger.DeployedFrom(w.pool, map[uint64]*ethclient.Client{id: client}))
			// A hanging RPC must not stop the other chains.
			chainCtx, cancel := context.WithTimeout(ctx, RoundTimeout)
			// Recorded money is booked even when this round's scan failed: it only adds rows below its own cursor.
			err := errors.Join(watch.ScanNew(chainCtx), book.ProcessChain(chainCtx, id))
			cancel()
			if err != nil {
				slog.Error("worker round", "chain", id, "err", chain.Redact(err))
			}
		})
		w.historical.Start(ctx, id, func(ctx context.Context) {
			rescanCtx, cancelRescan := context.WithTimeout(ctx, RescanTimeout)
			if rescanErr := historyWatch.Rescans(rescanCtx); rescanErr != nil {
				slog.Error("worker rescans", "chain", id, "err", chain.Redact(rescanErr))
			}
			cancelRescan()
			recoveryCtx, cancelRecovery := context.WithTimeout(ctx, 10*time.Second)
			if recoveryErr := historyWatch.Recover(recoveryCtx); recoveryErr != nil {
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
	for id, r := range w.rpcs {
		r.Close()
		delete(w.rpcs, id)
		delete(w.watchers, id)
		delete(w.historyWatchers, id)
		delete(w.balances, id)
	}
}
