// Package worker runs the worker's rounds: per enabled chain, the watcher's scan, then the ledger.
package worker

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"time"

	"github.com/ethereum/go-ethereum/ethclient"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/forwend/forwend/apps/backend/internal/ledger"
	"github.com/forwend/forwend/apps/backend/internal/watcher"
	"github.com/jackc/pgx/v5/pgxpool"
)

// RescanTimeout bounds each history job. A recovery round makes about five paced calls, each waiting up to 2 s for the
// budget its provider's other chains share.
const RescanTimeout = 30 * time.Second

const RoundTimeout = 2 * time.Minute

// haltCheckTimeout is long because a busy chain has many blocks to check; nothing waits for that job.
const haltCheckTimeout = time.Hour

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
	chains     map[uint64]*chainState
	jobs       chain.Jobs
	historical chain.Jobs
	halts      chain.Jobs
	budget     *chain.Budget
	alertedAt  time.Time
	// haltCheckEvery spaces the checks that must all agree before a halt ends.
	haltCheckEvery time.Duration
}

func New(pool *pgxpool.Pool, specs map[uint64]chain.Spec, rate float64, budget *chain.Budget) *Worker {
	return &Worker{budget: budget, pool: pool, specs: specs, rate: rate, chains: map[uint64]*chainState{},
		haltCheckEvery: 3 * time.Second}
}

var errUnknownChain = errors.New("enabled chain is not in the chain list")

func (w *Worker) ensureChain(id uint64) (*chainState, error) {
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
	for id, cs := range w.chains {
		if !slices.Contains(ids, id) {
			w.jobs.Cancel(id)
			w.historical.Cancel(id)
			if w.jobs.Idle(id) && w.historical.Idle(id) {
				cs.rpcs.Close()
				delete(w.chains, id)
			}
		}
	}
	for _, id := range ids {
		if !w.jobs.Idle(id) {
			continue
		}
		cs, err := w.ensureChain(id)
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
			recoveryCtx, cancelRecovery := context.WithTimeout(ctx, RescanTimeout)
			if recoveryErr := cs.history.Recover(recoveryCtx); recoveryErr != nil {
				slog.Error("worker recovery", "chain", id, "err", chain.Redact(recoveryErr))
			}
			cancelRecovery()
		})
	}
}

// clearHalt checks in the background whether a halted chain can go on. Its job and clients are its own: Tick cancels a
// halted chain's other jobs and closes their clients.
func (w *Worker) clearHalt(ctx context.Context, id uint64) {
	spec, known := w.specs[id]
	if !known {
		return
	}
	w.halts.Start(ctx, id, func(ctx context.Context) {
		r, err := chain.NewRPCs(spec, w.rate, w.budget)
		if err != nil {
			slog.Error("pick RPCs", "chain", id, "err", chain.Redact(err))
			return
		}
		defer r.Close()
		ctx, cancel := context.WithTimeout(ctx, haltCheckTimeout)
		defer cancel()
		if err := watcher.NewChain(w.pool, id, r.Client).ClearHalt(ctx, w.haltCheckEvery); err != nil {
			slog.Error("worker halt check", "chain", id, "err", chain.Redact(err))
		}
	})
}

func (w *Worker) Close() {
	w.jobs.Close()
	w.historical.Close()
	w.halts.Close()
	for id, cs := range w.chains {
		cs.rpcs.Close()
		delete(w.chains, id)
	}
}
