package balance

import (
	"context"
	"errors"
	"fmt"
	"math/big"
	"time"

	"github.com/ethereum/go-ethereum/ethclient"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/forwend/forwend/apps/backend/internal/ledger"
)

const (
	// One header read per chain per 3 s, however many users; the balance label is at most 3 s behind.
	headTTL = 3 * time.Second
	// A balance at a block hash never changes; this only frees the memory of heads already passed.
	balanceTTL = time.Minute
)

// ChainReader reads with each chain's RPC pool; a slow chain never holds up another.
type ChainReader struct {
	rpcs    map[uint64]chain.RPCs
	errs    map[uint64]error // chains whose RPC list can't confirm balances
	clients map[uint64]*ethclient.Client
	tags    map[uint64]string // the block tag of each chain's confirm tag (D-45)
	cache   *memoryCache
	// Recorded is the head the worker recorded (ledger.Head). Read reaches it when the node's tag trails it, as
	// Arbitrum's safe trails its batch head, so the wallet shows what In wallet already says.
	Recorded func(ctx context.Context, chainID uint64) (chain.Block, error)
}

// NewChainReader sends each RPC at most rate calls per second.
func NewChainReader(specs map[uint64]chain.Spec, rate float64, budget *chain.Budget) *ChainReader {
	c := &ChainReader{rpcs: map[uint64]chain.RPCs{}, errs: map[uint64]error{}, clients: map[uint64]*ethclient.Client{},
		tags: map[uint64]string{}, cache: newMemoryCache()}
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

// Read is a ledger.BalanceOf at the chain's confirmed head, read once per block, so it always matches its block.
func (c *ChainReader) Read(ctx context.Context, chainID uint64, token, holder string) (*big.Int, uint64, error) {
	client, err := c.Client(chainID)
	if err != nil {
		return nil, 0, err
	}
	head, err := c.cache.get(ctx, fmt.Sprintf("head/%d", chainID), headTTL,
		func(ctx context.Context) (any, error) {
			final, err := chain.Head(ctx, client, c.tags[chainID])
			if err != nil {
				return nil, fmt.Errorf("chain %d: read %s block: %w", chainID, c.tags[chainID], err)
			}
			if c.Recorded == nil {
				return final, nil
			}
			recorded, err := c.Recorded(ctx, chainID)
			switch {
			case errors.Is(err, ledger.ErrNoHead) || errors.Is(err, chain.ErrHalted):
				return final, nil // nothing recorded to reach, or nothing to trust there
			case err != nil:
				return nil, err
			case recorded.Number > final.Number:
				return recorded, nil
			}
			return final, nil
		})
	if err != nil {
		return nil, 0, err
	}
	final := head.(chain.Block)
	balance, err := c.cache.get(ctx, fmt.Sprintf("balance/%d/%s/%s/%s", chainID, token, holder, final.Hash.Hex()), balanceTTL,
		func(ctx context.Context) (any, error) {
			balance, err := chain.TokenBalanceAtHash(ctx, client, chainID, token, holder, final.Hash)
			if errors.Is(err, chain.ErrNoToken) {
				return new(big.Int), nil // a token deployed after that block holds nothing there
			}
			return balance, err
		})
	if err != nil {
		return nil, 0, err
	}
	// Each caller gets its own copy: the cached value is shared.
	return new(big.Int).Set(balance.(*big.Int)), final.Number, nil
}

func (c *ChainReader) Close() {
	for _, r := range c.rpcs {
		r.Close()
	}
}
