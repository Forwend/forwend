package ledger

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/jackc/pgx/v5"
)

// ErrNoHead: the watcher has not recorded its confirmed head with a hash yet, so a decision waits for it.
var ErrNoHead = errors.New("no confirmed head recorded yet")

type rowQuerier interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

// Head is the confirmed head the watcher recorded. Money decisions read chain state at its hash: a read of a block the
// chain dropped fails instead of answering from another fork.
func Head(ctx context.Context, db rowQuerier, chainID uint64) (chain.Block, error) {
	head, _, err := HeadAndScan(ctx, db, chainID)
	return head, err
}

// HeadAndScan is Head with the time of the newest block the watcher scanned. An old time means that the watcher
// stopped or is behind, so the chain's own confirmed head may be far ahead.
func HeadAndScan(ctx context.Context, db rowQuerier, chainID uint64) (chain.Block, time.Time, error) {
	var head chain.Block
	var hash *string
	var scanned int64
	var halted bool
	err := db.QueryRow(ctx, `SELECT last_finalized_block, last_finalized_hash, last_finalized_time,
		last_scanned_time, halted_at IS NOT NULL FROM chain_cursors WHERE chain_id = $1`, int64(chainID)).
		Scan(&head.Number, &hash, &head.Time, &scanned, &halted)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return chain.Block{}, time.Time{}, fmt.Errorf("chain %d: %w", chainID, ErrNoHead)
	case err != nil:
		return chain.Block{}, time.Time{}, fmt.Errorf("read chain %d confirmed head: %w", chainID, err)
	case halted:
		return chain.Block{}, time.Time{}, fmt.Errorf("chain %d: %w", chainID, chain.ErrHalted)
	case hash == nil:
		return chain.Block{}, time.Time{}, fmt.Errorf("chain %d: %w", chainID, ErrNoHead)
	}
	head.Hash = common.HexToHash(*hash)
	return head, time.Unix(scanned, 0), nil
}

// NotHalted is chain.ErrHalted while invoice's chain is halted: what was booked there may be wrong until the halt
// is cleared.
func NotHalted(ctx context.Context, db rowQuerier, invoiceID string) error {
	var halted bool
	if err := db.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM invoices i JOIN chain_cursors c ON c.chain_id = i.chain_id
		WHERE i.id = $1 AND c.halted_at IS NOT NULL)`, invoiceID).Scan(&halted); err != nil {
		return fmt.Errorf("read invoice %s chain halt: %w", invoiceID, err)
	}
	if halted {
		return fmt.Errorf("invoice %s: %w", invoiceID, chain.ErrHalted)
	}
	return nil
}
