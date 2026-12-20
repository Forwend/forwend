package balance

import (
	"context"
	"errors"
	"math/big"
	"sync"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/forwend/forwend/apps/backend/internal/chain"
)

const maxBlockEntries = 50_000

// memoryCache shares chain reads between requests: one read per key at a time, a value kept for ttl, an error not kept.
type memoryCache struct {
	mu      sync.Mutex
	entries map[string]*entry
	swept   time.Time
}

// entry is in flight while expires is zero.
type entry struct {
	done    chan struct{}
	value   any
	err     error
	expires time.Time
}

func newMemoryCache() *memoryCache {
	return &memoryCache{entries: map[string]*entry{}}
}

func (m *memoryCache) get(ctx context.Context, key string, ttl time.Duration,
	read func(context.Context) (any, error)) (any, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	now := time.Now()
	m.mu.Lock()
	e := m.entries[key]
	if e == nil || (!e.expires.IsZero() && now.After(e.expires)) {
		e = &entry{done: make(chan struct{})}
		m.entries[key] = e
		m.sweep(now)
		go m.fill(ctx, key, e, ttl, read)
	}
	m.mu.Unlock()
	select {
	case <-e.done:
		return e.value, e.err
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

// The starting request may leave while others wait, so its cancel doesn't stop the read; its deadline still bounds it.
func (m *memoryCache) fill(ctx context.Context, key string, e *entry, ttl time.Duration,
	read func(context.Context) (any, error)) {
	shared := context.WithoutCancel(ctx)
	if deadline, ok := ctx.Deadline(); ok {
		var cancel context.CancelFunc
		shared, cancel = context.WithDeadline(shared, deadline)
		defer cancel()
	}
	value, err := read(shared)
	m.mu.Lock()
	e.value, e.err, e.expires = value, err, time.Now().Add(ttl)
	if err != nil && m.entries[key] == e {
		delete(m.entries, key)
	}
	m.mu.Unlock()
	close(e.done)
}

// sweep drops expired values at most once a minute, so the keys of past blocks don't pile up. Call it with mu held.
func (m *memoryCache) sweep(now time.Time) {
	if now.Sub(m.swept) < time.Minute {
		return
	}
	m.swept = now
	for k, e := range m.entries {
		if !e.expires.IsZero() && now.After(e.expires) {
			delete(m.entries, k)
		}
	}
}

type balanceKey struct {
	token  string
	holder string
}

type blockGen struct {
	number  uint64
	hash    common.Hash
	entries map[balanceKey]*entry
}

type chainBlocks struct {
	curr *blockGen
	prev *blockGen
}

// blockCache caches immutable per-block balances for each chain, keeping only the current and previous block
// generations so passed blocks drop in O(1) without sweeping or retaining map buckets.
type blockCache struct {
	mu     sync.Mutex
	chains map[uint64]*chainBlocks
	limit  int
}

func newBlockCache(limit int) *blockCache {
	return &blockCache{chains: map[uint64]*chainBlocks{}, limit: limit}
}

func (bc *blockCache) lookupOrCreate(chainID uint64, block chain.Block, key balanceKey) (*entry, *blockGen, bool) {
	bc.mu.Lock()
	defer bc.mu.Unlock()
	gen := bc.generationLocked(chainID, block)
	if gen != nil {
		if e := gen.entries[key]; e != nil {
			return e, gen, false
		}
	}
	e := &entry{done: make(chan struct{})}
	if gen != nil && len(gen.entries) < bc.limit {
		gen.entries[key] = e
		return e, gen, true
	}
	return e, nil, true
}

func (bc *blockCache) generationLocked(chainID uint64, block chain.Block) *blockGen {
	cb := bc.chains[chainID]
	if cb == nil {
		cb = &chainBlocks{}
		bc.chains[chainID] = cb
	}
	if cb.curr != nil && cb.curr.hash == block.Hash {
		return cb.curr
	}
	if cb.prev != nil && cb.prev.hash == block.Hash {
		return cb.prev
	}
	if cb.curr == nil || block.Number >= cb.curr.number {
		cb.prev = cb.curr
		cb.curr = &blockGen{number: block.Number, hash: block.Hash, entries: map[balanceKey]*entry{}}
		return cb.curr
	}
	return nil
}

func (bc *blockCache) finish(jobs []balanceJob, results []chain.BalanceResult, batchErr error) {
	bc.mu.Lock()
	for i, j := range jobs {
		var val *big.Int
		var err error
		switch {
		case batchErr != nil:
			err = batchErr
		case errors.Is(results[i].Err, chain.ErrNoToken):
			val = new(big.Int) // a token deployed after that block holds nothing there
		case results[i].Err != nil:
			err = results[i].Err
		default:
			val = results[i].Amount
		}
		j.entry.value, j.entry.err = val, err
		if err != nil && j.gen != nil && j.gen.entries[j.key] == j.entry {
			delete(j.gen.entries, j.key)
		}
	}
	bc.mu.Unlock()
	for _, j := range jobs {
		close(j.entry.done)
	}
}
