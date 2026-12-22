// Package price keeps CoinGecko's USD prices of the stablecoins, for display only: money code never reads them.
package price

import (
	"context"
	"fmt"
	"maps"
	"slices"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// coinIDs maps an allowlist symbol to its CoinGecko coin; open-usd is our Tempo OUSD, origin-dollar is another.
var coinIDs = map[string]string{"USDC": "usd-coin", "USDT": "tether", "OUSD": "open-usd"}

var coinSymbols, coinIDList = splitCoinIDs(coinIDs)

func splitCoinIDs(m map[string]string) ([]string, []string) {
	symbols := slices.Sorted(maps.Keys(m))
	coins := make([]string, len(symbols))
	for i, s := range symbols {
		coins[i] = m[s]
	}
	return symbols, coins
}

// Coins pairs each allowlist symbol with its coin_prices id, for a query that values tokens itself.
func Coins() (symbols, coins []string) { return coinSymbols, coinIDList }

// Token is an enabled token's price; USD is "" without one.
type Token struct {
	ChainID uint64
	Token   string
	USD     string
}

// List gives every enabled token, by chain id, with its coin's latest price.
func List(ctx context.Context, pool *pgxpool.Pool) ([]Token, error) {
	rows, err := pool.Query(ctx, `SELECT t.chain_id, t.contract, coalesce(p.usd::text, '')
		FROM tokens t JOIN chains c ON c.chain_id = t.chain_id
		LEFT JOIN unnest($1::text[], $2::text[]) AS m (symbol, coin_id) ON m.symbol = t.symbol
		LEFT JOIN coin_prices p ON p.coin_id = m.coin_id
		WHERE t.enabled AND c.enabled ORDER BY t.chain_id, t.symbol, t.contract`, coinSymbols, coinIDList)
	if err != nil {
		return nil, fmt.Errorf("list prices: %w", err)
	}
	list, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Token])
	if err != nil {
		return nil, fmt.Errorf("list prices: %w", err)
	}
	return list, nil
}
