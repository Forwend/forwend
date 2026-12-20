package database

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// connectTimeout bounds Open's first connection, so a database that does not answer stops the process at startup.
const connectTimeout = 10 * time.Second

func Open(ctx context.Context, url string) (*pgxpool.Pool, error) {
	config, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, fmt.Errorf("open Postgres pool: %w", err)
	}
	// Compiling a query (JIT) costs more than these short queries run: 0.40 s of a 0.43 s payment link list.
	config.ConnConfig.RuntimeParams["jit"] = "off"
	// Reclaim connections left idle inside an abandoned transaction before they hold locks or block vacuum.
	config.ConnConfig.RuntimeParams["idle_in_transaction_session_timeout"] = "60000"
	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		return nil, fmt.Errorf("open Postgres pool: %w", err)
	}
	ping, cancel := context.WithTimeout(ctx, connectTimeout)
	defer cancel()
	if err := pool.Ping(ping); err != nil {
		pool.Close()
		return nil, fmt.Errorf("connect to Postgres: %w", err)
	}
	return pool, nil
}
