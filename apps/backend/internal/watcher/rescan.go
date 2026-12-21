package watcher

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/jackc/pgx/v5"
)

// RescanLimit bounds rescans per chain per round, so Check status calls take a bounded share of RPC budget.
const RescanLimit = 5

// rescanChunks log ranges at most per invoice per round.
const rescanChunks = 5

// Rescans never moves the chain's cursor, so the regular scan skips no blocks; past watchedAfterDeadline, none run.
func (c *Chain) Rescans(ctx context.Context) error {
	if _, err := c.pool.Exec(ctx, `UPDATE invoice_rechecks r SET rescan_requested_at = NULL, rescan_from_block = NULL,
		    rescanned_at = now()
		FROM invoices i WHERE i.id = r.invoice_id AND i.chain_id = $1 AND r.rescan_requested_at IS NOT NULL
		  AND i.settle_deadline <= extract(epoch FROM now())::bigint - $2`,
		c.chainID, int64(watchedAfterDeadline/time.Second)); err != nil {
		return fmt.Errorf("drop chain %d rescans outside the watch window: %w", c.chainID, err)
	}
	// A minute before creation: the database's clock and the chain's block times can differ a little.
	rows, err := c.pool.Query(ctx, `SELECT r.invoice_id, i.receive_address, i.token_contract, `+finalOnlySQL+`,
		    r.rescan_from_block, i.created_block, floor(extract(epoch FROM i.created_at))::bigint - 60
		FROM invoice_rechecks r JOIN invoices i ON i.id = r.invoice_id
		WHERE i.chain_id = $1 AND r.rescan_requested_at IS NOT NULL
          AND (r.rescan_retry_at IS NULL OR r.rescan_retry_at <= now()) ORDER BY r.rescan_requested_at LIMIT $2`,
		c.chainID, RescanLimit)
	if err != nil {
		return fmt.Errorf("read chain %d rescans: %w", c.chainID, err)
	}
	type ask struct {
		id, receive  string
		inv          receiver
		from         *int64
		createdBlock *int64
		created      int64
	}
	asks, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (ask, error) {
		var a ask
		var token string
		err := row.Scan(&a.id, &a.receive, &token, &a.inv.finalOnly, &a.from, &a.createdBlock, &a.created)
		a.inv.token = common.HexToAddress(token)
		return a, err
	})
	if err != nil {
		return fmt.Errorf("read chain %d rescans: %w", c.chainID, err)
	}
	// One invoice that keeps failing must not hold up the others queued behind it.
	var failed []error
	for _, a := range asks {
		a.inv.invoiceID = a.id
		if err := c.rescanOne(ctx, a.receive, a.inv, a.from, a.createdBlock, a.created); err != nil {
			failed = append(failed, err)
			retryCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
			_, retryErr := c.pool.Exec(retryCtx, "UPDATE invoice_rechecks SET rescan_retry_at=now()+interval '1 minute' WHERE invoice_id=$1", a.id)
			cancel()
			failed = append(failed, retryErr)
		}
	}
	return errors.Join(failed...)
}

func (c *Chain) rescanOne(ctx context.Context, receive string, inv receiver, saved, createdBlock *int64, created int64) error {
	id := inv.invoiceID
	var from uint64
	if saved != nil {
		from = uint64(*saved)
	} else {
		useCreated := false
		if createdBlock != nil && *createdBlock >= 0 {
			// Guard against stale cursors recorded before the chain caught up: verify the block isn't far older than created.
			b := uint64(*createdBlock)
			_, hdrs, herr := c.headers(ctx, nil, []uint64{b})
			if herr == nil {
				if h, ok := hdrs[b]; ok && uint64(h.Timestamp)+300 >= uint64(max(created, 0)) {
					from = uint64(max(*createdBlock-32, 0))
					useCreated = true
				}
			}
		}
		if !useCreated {
			var err error
			if from, err = c.blockAt(ctx, uint64(max(created, 0))); err != nil {
				return err
			}
		}
		if _, err := c.pool.Exec(ctx, "UPDATE invoice_rechecks SET rescan_from_block=$2 WHERE invoice_id=$1", id, from); err != nil {
			return fmt.Errorf("save invoice %s rescan start: %w", id, err)
		}
	}
	next, done, err := c.rescan(ctx, common.HexToAddress(receive), inv, from)
	if chain.Missing(err) {
		// An invoice older than the history the RPCs keep: its rescan moves past the pruned blocks.
		kept, ok, prunedErr := c.pruned(ctx, from)
		if prunedErr != nil || !ok {
			return errors.Join(err, prunedErr)
		}
		slog.Warn("rescan skips blocks no RPC keeps any more", "invoice", id, "chain", c.chainID, "from", from, "to", kept-1)
		next, done, err = kept, false, nil
	}
	if err != nil {
		return err
	}
	if done {
		_, err = c.pool.Exec(ctx, `UPDATE invoice_rechecks SET rescan_requested_at = NULL, rescan_from_block = NULL,
			rescanned_at = now(), rescan_retry_at=NULL WHERE invoice_id = $1`, id)
	} else {
		_, err = c.pool.Exec(ctx, "UPDATE invoice_rechecks SET rescan_from_block = $2, rescan_retry_at=NULL WHERE invoice_id = $1", id, next)
	}
	if err != nil {
		return fmt.Errorf("save invoice %s rescan: %w", id, err)
	}
	return nil
}

func (c *Chain) rescan(ctx context.Context, addr common.Address, inv receiver, from uint64) (next uint64, done bool, err error) {
	latest, err := c.eth.BlockNumber(ctx)
	if err != nil {
		return 0, false, fmt.Errorf("read chain %d latest block: %w", c.chainID, err)
	}
	hi := min(latest, from+rescanChunks*c.span-1)
	invoices := map[common.Address]receiver{addr: inv}
	found, _, _, _, err := c.scanLogs(ctx, from, hi, from, hi, invoices, nil, wallets{})
	if err != nil {
		return 0, false, err
	}
	numbers := []uint64{}
	for _, l := range found {
		numbers = append(numbers, l.BlockNumber)
	}
	h, err := c.confirmedHead(ctx, numbers, nil, finalOnly(found, invoices))
	if err != nil {
		return 0, false, err
	}
	deposits, _ := depositsOf(found, h.blocks, invoices, min(uint64(h.confirmed.Number), h.recorded), uint64(h.finalized.Number))
	tx, err := c.pool.Begin(ctx)
	if err != nil {
		return 0, false, fmt.Errorf("record invoice %s rescan: %w", inv.invoiceID, err)
	}
	defer tx.Rollback(ctx)
	if err := c.insertDeposits(ctx, tx, deposits); err != nil {
		return 0, false, err
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, false, fmt.Errorf("record invoice %s rescan: %w", inv.invoiceID, err)
	}
	return hi + 1, hi >= latest, nil
}

var errBlockMissing = errors.New("read chain block for a rescan: not found")

// blockAt is the first block at or after Unix time t, galloping back from the cursor (or latest) before bisecting.
func (c *Chain) blockAt(ctx context.Context, t uint64) (uint64, error) {
	timeOf := func(n uint64) (uint64, error) {
		_, headers, err := c.headers(ctx, nil, []uint64{n})
		if err != nil {
			return 0, err
		}
		h, ok := headers[n]
		if !ok {
			return 0, errBlockMissing
		}
		return uint64(h.Timestamp), nil
	}
	isMissing := func(err error) bool {
		return errors.Is(err, errBlockMissing) || chain.Missing(err)
	}

	var hi uint64
	hiChecked := false
	var cursorBlock, cursorTime uint64
	err := c.pool.QueryRow(ctx, `SELECT last_scanned_block, last_scanned_time FROM chain_cursors WHERE chain_id = $1`,
		c.chainID).Scan(&cursorBlock, &cursorTime)
	if err == nil && cursorTime >= t {
		hi = cursorBlock
	} else {
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return 0, fmt.Errorf("read chain %d cursor: %w", c.chainID, err)
		}
		latest, err := c.eth.BlockNumber(ctx)
		if err != nil {
			return 0, fmt.Errorf("read chain %d latest block: %w", c.chainID, err)
		}
		if latest == 0 {
			return 0, nil
		}
		at, err := timeOf(latest)
		if err != nil {
			return 0, err
		}
		if at < t {
			return latest, nil
		}
		hi, hiChecked = latest, true
	}
	if hi == 0 {
		return 0, nil
	}

	// Step back in doubling strides until a block is strictly older than t, keeping [lo, hi] narrow and off pruned blocks.
	lo := uint64(0)
	for step := uint64(256); ; step *= 2 {
		var probe uint64
		if hi > step {
			probe = hi - step
		}
		at, err := timeOf(probe)
		if err != nil {
			if isMissing(err) {
				lo = probe + 1
				break
			}
			return 0, err
		}
		if at < t {
			lo = probe + 1
			break
		}
		hi, hiChecked = probe, true
		if probe == 0 {
			return 0, nil
		}
	}
	for lo < hi {
		mid := lo + (hi-lo)/2
		at, err := timeOf(mid)
		if err != nil {
			if isMissing(err) {
				lo = mid + 1
				continue
			}
			return 0, err
		}
		if at < t {
			lo = mid + 1
		} else {
			hi, hiChecked = mid, true
		}
	}
	if !hiChecked {
		if _, err := timeOf(hi); err != nil {
			return 0, err
		}
	}
	return lo, nil
}
