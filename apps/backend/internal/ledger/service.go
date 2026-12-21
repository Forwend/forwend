package ledger

import (
	"context"

	"github.com/ethereum/go-ethereum/ethclient"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Service struct {
	pool     *pgxpool.Pool
	balance  BalanceOf
	deployed DeployedAt
	prefetch func(context.Context, uint64, []chain.BalanceCall) *roundSnapshot
}

func NewService(pool *pgxpool.Pool, balance BalanceOf, deployed DeployedAt) *Service {
	return &Service{pool: pool, balance: balance, deployed: deployed}
}

// NewChainService runs a chain's ledger round with one shared head snapshot and batched off-tx balance prefetching.
func NewChainService(pool *pgxpool.Pool, chainID uint64, client *ethclient.Client) *Service {
	snap := &balanceSnapshot{db: pool, client: client}
	return &Service{
		pool:     pool,
		balance:  snap.read,
		deployed: DeployedFrom(pool, map[uint64]*ethclient.Client{chainID: client}),
		prefetch: func(ctx context.Context, id uint64, calls []chain.BalanceCall) *roundSnapshot {
			return prefetchAtHead(ctx, id, client, calls, snap.head)
		},
	}
}
