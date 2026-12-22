package balance

import (
	"context"
	"errors"
	"fmt"
	"math/big"
	"sync"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/ethclient"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/forwend/forwend/apps/backend/internal/ledger"
)

const (
	// One head per chain per 3 s, however many users.
	headTTL = 3 * time.Second
	// scanFresh is how old the watcher's newest scanned block may be for its recorded head to stand for the chain's.
	scanFresh = time.Minute
	// Coalesce concurrent balanceOf misses for the same chain and block hash into one JSON-RPC batch.
	balanceBatchWindow = 3 * time.Millisecond
	// Keep each batch at or below the WebSocket batch limit so wss endpoints can serve it too.
	balanceBatchMax = 50
)

type batchKey struct {
	chainID uint64
	hash    common.Hash
}

type balanceJob struct {
	key         balanceKey
	entry       *entry
	gen         *blockGen
	deadline    time.Time
	hasDeadline bool
}

type balanceBatch struct {
	jobs    []balanceJob
	timer   *time.Timer
	flushed bool
}

// ChainReader reads with each chain's RPC pool; a slow chain never holds up another.
type ChainReader struct {
	rpcs     map[uint64]chain.RPCs
	errs     map[uint64]error // chains whose RPC list can't confirm balances
	clients  map[uint64]*ethclient.Client
	tags     map[uint64]string // the block tag of each chain's confirm tag (D-45)
	heads    *headCache
	balances *blockCache

	batchMu     sync.Mutex
	batches     map[batchKey]*balanceBatch
	batchWindow time.Duration
	closed      bool

	// Recorded is the head the worker recorded and its newest scanned block's time (ledger.HeadAndScan). While the
	// worker keeps up, Read uses that head and asks no node for one. Otherwise Read takes the newer of it and the
	// node's tag: a node can name a block below the recorded one, as Arbitrum's safe trails its batch head.
	Recorded func(ctx context.Context, chainID uint64) (chain.Block, time.Time, error)
}

// NewChainReader sends each RPC at most rate calls per second.
func NewChainReader(specs map[uint64]chain.Spec, rate float64, budget *chain.Budget) *ChainReader {
	c := &ChainReader{
		rpcs:        map[uint64]chain.RPCs{},
		errs:        map[uint64]error{},
		clients:     map[uint64]*ethclient.Client{},
		tags:        map[uint64]string{},
		heads:       newHeadCache(),
		balances:    newBlockCache(maxBlockEntries),
		batches:     map[batchKey]*balanceBatch{},
		batchWindow: balanceBatchWindow,
	}
	for id, spec := range specs {
		c.tags[id] = chain.HeadTag(spec.ConfirmTag)
		r, err := chain.NewRPCs(spec, rate, budget)
		if err != nil {
			c.errs[id] = err
			continue
		}
		c.rpcs[id], c.clients[id] = r, ethclient.NewClient(r.Client)
	}
	return c
}

// Client is the chain's RPC client, for reads at the latest block such as a send's checks.
func (c *ChainReader) Client(chainID uint64) (*ethclient.Client, error) {
	if err := c.errs[chainID]; err != nil {
		return nil, err
	}
	client, ok := c.clients[chainID]
	if !ok {
		return nil, fmt.Errorf("no RPC for chain %d", chainID)
	}
	return client, nil
}

func (c *ChainReader) head(ctx context.Context, chainID uint64, client *ethclient.Client) (chain.Block, error) {
	return c.heads.get(ctx, chainID, headTTL, func(ctx context.Context) (chain.Block, error) {
		var recorded chain.Block
		if c.Recorded != nil {
			head, scanned, err := c.Recorded(ctx, chainID)
			switch {
			case errors.Is(err, ledger.ErrNoHead) || errors.Is(err, chain.ErrHalted):
				// Nothing recorded to reach, or nothing to trust there.
			case err != nil:
				return chain.Block{}, err
			case time.Since(scanned) < scanFresh:
				return head, nil
			default:
				recorded = head
			}
		}
		final, err := chain.Head(ctx, client, c.tags[chainID])
		if err != nil {
			return chain.Block{}, fmt.Errorf("chain %d: read %s block: %w", chainID, c.tags[chainID], err)
		}
		if recorded.Number > final.Number {
			return recorded, nil
		}
		return final, nil
	})
}

// Read is a ledger.BalanceOf at the chain's confirmed head, read once per block, so it always matches its block.
func (c *ChainReader) Read(ctx context.Context, chainID uint64, token, holder string) (*big.Int, uint64, error) {
	if err := ctx.Err(); err != nil {
		return nil, 0, err
	}
	client, err := c.Client(chainID)
	if err != nil {
		return nil, 0, err
	}
	final, err := c.head(ctx, chainID, client)
	if err != nil {
		return nil, 0, err
	}
	key := balanceKey{token: token, holder: holder}
	e, gen, owner := c.balances.lookupOrCreate(chainID, final, key)
	if owner {
		deadline, hasDeadline := ctx.Deadline()
		c.enqueueBalance(batchKey{chainID: chainID, hash: final.Hash}, client, balanceJob{
			key:         key,
			entry:       e,
			gen:         gen,
			deadline:    deadline,
			hasDeadline: hasDeadline,
		})
	}
	select {
	case <-e.done:
		if e.err != nil {
			return nil, 0, e.err
		}
		// Each caller gets its own copy: the cached value is shared.
		return new(big.Int).Set(e.value), final.Number, nil
	case <-ctx.Done():
		return nil, 0, ctx.Err()
	}
}

func (c *ChainReader) enqueueBalance(bk batchKey, client *ethclient.Client, job balanceJob) {
	c.batchMu.Lock()
	if c.closed {
		c.batchMu.Unlock()
		c.balances.finish([]balanceJob{job}, nil, context.Canceled)
		return
	}
	b := c.batches[bk]
	if b == nil {
		b = &balanceBatch{jobs: make([]balanceJob, 0, 8)}
		c.batches[bk] = b
		b.timer = time.AfterFunc(c.batchWindow, func() {
			c.flushBatch(bk, client, b)
		})
	}
	b.jobs = append(b.jobs, job)
	full := len(b.jobs) >= balanceBatchMax
	if full {
		delete(c.batches, bk)
		b.flushed = true
		if b.timer != nil {
			b.timer.Stop()
		}
	}
	c.batchMu.Unlock()
	if full {
		go c.runBatch(bk, client, b.jobs)
	}
}

func (c *ChainReader) flushBatch(bk batchKey, client *ethclient.Client, b *balanceBatch) {
	c.batchMu.Lock()
	if b.flushed {
		c.batchMu.Unlock()
		return
	}
	b.flushed = true
	if c.batches[bk] == b {
		delete(c.batches, bk)
	}
	jobs := b.jobs
	c.batchMu.Unlock()
	c.runBatch(bk, client, jobs)
}

func (c *ChainReader) runBatch(bk batchKey, client *ethclient.Client, jobs []balanceJob) {
	ctx, cancel := batchContext(jobs)
	defer cancel()
	calls := make([]chain.BalanceCall, len(jobs))
	for i, j := range jobs {
		calls[i] = chain.BalanceCall{Token: j.key.token, Holder: j.key.holder}
	}
	results, err := chain.TokenBalancesAtHash(chain.WithoutRecheck(ctx), client, bk.chainID, calls, bk.hash)
	c.balances.finish(jobs, results, err)
}

func batchContext(jobs []balanceJob) (context.Context, context.CancelFunc) {
	var latest time.Time
	for _, j := range jobs {
		if !j.hasDeadline {
			return context.Background(), func() {}
		}
		if j.deadline.After(latest) {
			latest = j.deadline
		}
	}
	if latest.IsZero() {
		return context.Background(), func() {}
	}
	return context.WithDeadline(context.Background(), latest)
}

func (c *ChainReader) Close() {
	c.batchMu.Lock()
	c.closed = true
	pending := c.batches
	c.batches = map[batchKey]*balanceBatch{}
	for _, b := range pending {
		b.flushed = true
		if b.timer != nil {
			b.timer.Stop()
		}
	}
	c.batchMu.Unlock()
	for _, b := range pending {
		c.balances.finish(b.jobs, nil, context.Canceled)
	}
	for _, r := range c.rpcs {
		r.Close()
	}
}
