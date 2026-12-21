package watcher

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/jackc/pgx/v5"
)

// haltRescan blocks below the recorded head may have been dropped: ClearHalt checks every row confirmed there, and
// recovery reads them again for the new fork's deposits. About half a day on Base and Arbitrum, far more than finalized trails their head.
const haltRescan = 100 * MaxRange

// ClearHalt ends a halt whose rollback dropped nothing recorded, once the chain's finalized head has passed the
// recorded one and so decided the fork. HaltAfter answers in a row, spaced by every or more, must agree: a node still on the
// dropped fork would show its blocks as kept. cleared_at stays as it is: no row was reviewed, so one mined again later
// still halts the chain. A chain that confirms at finalized broke finality itself: only an operator clears that.
func (c *Chain) ClearHalt(ctx context.Context, every time.Duration) error {
	var recorded uint64
	var halted time.Time
	err := c.pool.QueryRow(ctx, `SELECT cur.last_finalized_block, cur.halted_at
		FROM chains ch JOIN chain_cursors cur ON cur.chain_id = ch.chain_id
		WHERE ch.chain_id = $1 AND ch.confirm_tag <> 'finalized' AND cur.halted_at IS NOT NULL`, c.chainID).
		Scan(&recorded, &halted)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("read chain %d halt: %w", c.chainID, err)
	}
	// Every row, not only the newest: until its head passes the recorded one, the new fork's rows are confirmed too, so a
	// kept block says nothing about the rows below it.
	rows, err := c.pool.Query(ctx, `SELECT DISTINCT block_number, block_hash FROM (
		    SELECT block_number, block_hash FROM chain_transfers WHERE chain_id = $1 AND status = 'confirmed'
		    UNION ALL SELECT block_number, block_hash FROM wallet_transfers WHERE chain_id = $1 AND status = 'confirmed'
		    UNION ALL SELECT block_number, block_hash FROM receiver_outflows WHERE chain_id = $1) r
		WHERE block_number > $2::bigint - $3::bigint`, c.chainID, recorded, haltRescan)
	if err != nil {
		return fmt.Errorf("read chain %d confirmed rows: %w", c.chainID, err)
	}
	type block struct {
		Number uint64
		Hash   string
	}
	confirmed, err := pgx.CollectRows(rows, pgx.RowToStructByPos[block])
	if err != nil {
		return fmt.Errorf("read chain %d confirmed rows: %w", c.chainID, err)
	}
	var numbers []uint64
	for _, b := range confirmed {
		numbers = append(numbers, b.Number)
	}
	// Many heights cost much RPC budget, which other chains share: they are asked more slowly.
	// ponytail: each height is asked HaltAfter times; about 400 fill the worker's hour, and then an operator decides.
	every *= time.Duration(1 + len(numbers)/10)
	for i := range HaltAfter {
		if i > 0 {
			select {
			case <-ctx.Done():
				return fmt.Errorf("check chain %d halt: %w", c.chainID, ctx.Err())
			case <-time.After(every):
			}
		}
		finalized, now, err := c.headers(ctx, []string{"finalized"}, numbers)
		if err != nil {
			return err
		}
		if uint64(finalized[0].Number) < recorded {
			return nil
		}
		for _, b := range confirmed {
			at, ok := now[b.Number]
			if !ok {
				return fmt.Errorf("read chain %d block %d: not found", c.chainID, b.Number)
			}
			if hash := hexutil.Encode(at.Hash[:]); hash != b.Hash {
				slog.Error("ALERT the rollback dropped a confirmed row; the halt stays", "chain", c.chainID, "height", b.Number,
					"recorded", b.Hash, "now", hash)
				return nil
			}
		}
	}
	if err := c.prepareRecovery(ctx); err != nil {
		return fmt.Errorf("prepare chain %d recovery: %w", c.chainID, err)
	}
	tag, err := c.pool.Exec(ctx, `WITH cleared AS (
		    UPDATE chain_cursors SET halted_at = NULL, last_finalized_hash = NULL
		    WHERE chain_id = $1 AND halted_at = $2
		    RETURNING chain_id, last_finalized_block)
		UPDATE chain_recoveries r SET target_block = greatest(r.target_block, c.last_finalized_block),
		    next_block = least(r.next_block, greatest(c.last_finalized_block - $3::bigint, 0))
		FROM cleared c WHERE r.chain_id = c.chain_id`, c.chainID, halted, haltRescan)
	if err != nil {
		return fmt.Errorf("clear chain %d halt: %w", c.chainID, err)
	}
	if tag.RowsAffected() > 0 {
		slog.Warn("chain halt cleared: the rollback dropped nothing recorded", "chain", c.chainID, "height", recorded)
	}
	return nil
}
