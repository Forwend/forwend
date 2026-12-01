package ledger

import (
	"context"
	"errors"
	"fmt"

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
	var head chain.Block
	var hash *string
	var halted bool
	err := db.QueryRow(ctx, `SELECT last_finalized_block, last_finalized_hash, last_finalized_time, halted_at IS NOT NULL
		FROM chain_cursors WHERE chain_id = $1`, int64(chainID)).Scan(&head.Number, &hash, &head.Time, &halted)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return chain.Block{}, fmt.Errorf("chain %d: %w", chainID, ErrNoHead)
	case err != nil:
		return chain.Block{}, fmt.Errorf("read chain %d confirmed head: %w", chainID, err)
	case halted:
		return chain.Block{}, fmt.Errorf("chain %d: %w", chainID, chain.ErrHalted)
	case hash == nil:
		return chain.Block{}, fmt.Errorf("chain %d: %w", chainID, ErrNoHead)
	}
	head.Hash = common.HexToHash(*hash)
	return head, nil
}

// NotHalted is chain.ErrHalted while invoice's chain is halted: what was booked there may be wrong until an operator
// clears it.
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
