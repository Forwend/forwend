// Package watcher records Transfer deposits to receive addresses and profile-wallet transfers, then confirms them.
package watcher

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"slices"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/ethclient"
	"github.com/ethereum/go-ethereum/rpc"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	// MaxRange is the most blocks one eth_getLogs covers; a range every endpoint refuses halves, down to receipts.
	MaxRange = 2000
	// RescanDepth confirmed blocks are read again every scan, so one empty eth_getLogs answer is never the last look.
	RescanDepth = MaxRange
	MaxBatch    = 100
	// growAfter accepted queries or batches double a narrowed log range or batch again, up to MaxRange or MaxBatch.
	growAfter = 10
	// scanShare of a scan's deadline goes to reading logs; the rest is kept for headers and the commit.
	scanShare = 0.6
	// HaltAfter scans in a row that see a rollback halt the chain: a minute or more at the 3 s poll. A node on another
	// fork, or a batch a balancer split over nodes, answers right again within seconds. Meanwhile scans record nothing
	// and reads at the dropped hash fail, so nothing settles; the ledger still books rows recorded before when it needs
	// no chain read, and option choice, Reopen and ops return still run: they look only at halted_at.
	HaltAfter = 20
	// addressCapTTL retries addressless eth_getLogs and resets learned address caps once a primary RPC recovers.
	addressCapTTL = 10 * time.Minute
)

// Run one Chain per chain: two at once would race on the cursor.
type Chain struct {
	pool              *pgxpool.Pool
	chainID           uint64
	rpc               *rpc.Client
	eth               *ethclient.Client
	span              uint64
	accepted          int
	batchSize         int
	batchAccepted     int
	addressLimit      int
	addressLimitAt    time.Time
	addressRequired   bool
	addressRequiredAt time.Time
	prunedAt          time.Time
	prunedBlock       uint64
	rollbacks         int // scans in a row that saw a rollback; a restart counts again
}

func NewChain(pool *pgxpool.Pool, chainID uint64, client *rpc.Client) *Chain {
	return &Chain{pool: pool, chainID: chainID, rpc: client, eth: ethclient.NewClient(client), span: MaxRange, batchSize: MaxBatch}
}

type logKey struct {
	blockHash string
	index     uint64
}

type pending struct {
	id          int64
	blockNumber uint64
	blockHash   string
	logIndex    uint64
}

// Scan reads from RescanDepth below the confirmed head to latest, in one transaction; it is idempotent.
func (c *Chain) Scan(ctx context.Context) error {
	latest, err := c.eth.BlockNumber(ctx)
	if err != nil {
		return fmt.Errorf("read chain %d latest block: %w", c.chainID, err)
	}
	from, err := c.start(ctx)
	if err != nil {
		return err
	}
	return c.scanRange(ctx, from, min(latest, from+scanChunks*c.span-1), nil, from, from)
}

// scanRange records what it read up to latest, or whole ranges read within scanShare of the deadline, always past must.
func (c *Chain) scanRange(ctx context.Context, from, latest uint64, recovery *recoveryProgress, walletFrom, must uint64) error {
	invoices, err := c.invoices(ctx)
	if err != nil {
		return err
	}
	receivers, err := c.holding(ctx, invoices)
	if err != nil {
		return err
	}
	wallets, err := c.wallets(ctx)
	if err != nil {
		return err
	}
	logs, walletLogs, outflowLogs, next, readErr := c.scanLogs(ctx, from, latest, walletFrom, must, invoices, receivers, wallets)
	if next == from && from <= latest { // nothing read; past latest is recorded so recovery ends
		return readErr
	}
	latest = next - 1
	if recovery != nil {
		recovery.next = latest + 1
	}
	open, err := c.pending(ctx, "chain_transfers")
	if err != nil {
		return err
	}
	openWallet, err := c.pending(ctx, "wallet_transfers")
	if err != nil {
		return err
	}

	pendingBlocks := map[uint64]bool{}
	for _, p := range open {
		if p.blockNumber < from && p.blockNumber <= latest {
			pendingBlocks[p.blockNumber] = true
		}
	}
	for _, p := range openWallet {
		if p.blockNumber < walletFrom && p.blockNumber <= latest {
			pendingBlocks[p.blockNumber] = true
		}
	}
	var heights []uint64
	for n := range pendingBlocks {
		heights = append(heights, n)
	}
	slices.Sort(heights)
	for len(heights) > 0 {
		lo, hi, used := heights[0], heights[0], 1
		for used < len(heights) && heights[used]-lo < MaxRange {
			hi = heights[used]
			used++
		}
		pendingInvoices, pendingReceivers := invoices, receivers
		if lo >= from {
			pendingInvoices, pendingReceivers = nil, nil
		}
		found, foundWallet, foundOutflows, _, err := c.scanLogs(ctx, lo, hi, lo, hi, pendingInvoices, pendingReceivers, wallets)
		if err != nil {
			return errors.Join(readErr, err)
		}
		logs, walletLogs = append(logs, found...), append(walletLogs, foundWallet...)
		outflowLogs = append(outflowLogs, foundOutflows...)
		heights = heights[used:]
	}

	logs, walletLogs, outflowLogs, err = c.filterConfirmed(ctx, logs, walletLogs, outflowLogs, wallets)
	if err != nil {
		return errors.Join(readErr, err)
	}

	// The confirmed head and every block we judge come from one batch, so usually from one node.
	var judged []uint64
	for _, l := range logs {
		judged = append(judged, l.BlockNumber)
	}
	for _, l := range walletLogs {
		judged = append(judged, l.BlockNumber)
	}
	for _, l := range outflowLogs {
		judged = append(judged, l.BlockNumber)
	}
	for _, p := range open {
		judged = append(judged, p.blockNumber)
	}
	for _, p := range openWallet {
		judged = append(judged, p.blockNumber)
	}
	h, err := c.confirmedHead(ctx, judged, []uint64{latest}, finalOnly(logs, invoices))
	if err != nil {
		return c.halts(ctx, h.recordedHash, err)
	}
	final, headers := h.confirmed, h.blocks
	finalized := uint64(final.Number)
	if recovery != nil { // only the fast scan moves the confirmed head; recovery confirms below it
		finalized = min(finalized, h.recorded)
		recovery.confirmed = finalized
	}

	deposits, seen := depositsOf(logs, headers, invoices, finalized, uint64(h.finalized.Number))
	outflows, err := c.outflowsFrom(ctx, outflowLogs, headers, receivers, finalized, nil)
	if err != nil {
		return errors.Join(readErr, err)
	}
	deployed, err := c.deployTimes(ctx, outflows, finalized)
	if err != nil {
		return errors.Join(readErr, err)
	}
	transfers := wallets.transfers(walletLogs, openWallet, headers, finalized, seen)
	// A detected row is reorged only when the chain shows another block at its height: a missing log proves nothing.
	reorgedOf := func(open []pending) []int64 {
		var reorged []int64
		for _, p := range open {
			h, ok := headers[p.blockNumber]
			if !seen[logKey{p.blockHash, p.logIndex}] && ok && hexutil.Encode(h.Hash[:]) != p.blockHash {
				reorged = append(reorged, p.id)
			}
		}
		return reorged
	}
	// The cursor's head never passes what this scan read; its time is that block's, for expiry.
	head, ok := headers[latest]
	if finalized > latest {
		if !ok {
			return fmt.Errorf("read chain %d block %d: not found", c.chainID, latest)
		}
		final = head
	}
	if !ok { // a lagging node: keep the confirmed head's time
		head = header{Number: hexutil.Uint64(latest), Timestamp: final.Timestamp}
	}
	err = c.halts(ctx, h.recordedHash, c.record(ctx, reorgedOf(open), deposits, reorgedOf(openWallet), transfers, outflows,
		deployed, final, head, recovery))
	if err == nil {
		c.rollbacks = 0
	}
	return errors.Join(err, readErr)
}

// scanLogs reads whole log ranges from from (wallets from walletFrom); past must it stops at scanShare of the deadline.
func (c *Chain) scanLogs(ctx context.Context, from, latest, walletFrom, must uint64, invoices, receivers map[common.Address]receiver,
	wallets wallets) (logs, walletLogs, outflowLogs []types.Log, next uint64, err error) {
	began := time.Now()
	deadline, bounded := ctx.Deadline()
	lo := from
	for lo <= latest {
		if bounded && lo > must && time.Since(began) > time.Duration(scanShare*float64(deadline.Sub(began))) {
			break
		}
		hi := min(lo+c.span-1, latest)
		var found, foundWallet, foundOutflows []types.Log
		var err error
		if len(invoices) > 0 {
			found, err = c.logs(ctx, lo, hi, invoices)
		}
		if err == nil && len(receivers) > 0 {
			foundOutflows, err = c.outflowLogs(ctx, lo, hi, receivers)
		}
		if err == nil && hi >= walletFrom {
			foundWallet, err = c.walletLogs(ctx, max(lo, walletFrom), hi, wallets)
		}
		if c.narrow(err) {
			continue
		}
		if err != nil {
			return logs, walletLogs, outflowLogs, lo, err
		}
		logs, walletLogs = append(logs, found...), append(walletLogs, foundWallet...)
		outflowLogs = append(outflowLogs, foundOutflows...)
		lo = hi + 1
	}
	return logs, walletLogs, outflowLogs, lo, nil
}

// heads is what one judging batch read: the chain's confirmed head, finalized when asked for, the judged blocks, and
// the head the watcher recorded before (0 and no hash for none).
type heads struct {
	confirmed, finalized header
	blocks               map[uint64]header
	recorded             uint64
	recordedHash         *string
}

// rollback: the chain shows another block where the watcher recorded one at or below its confirmed head. The scan that
// sees it records nothing.
type rollback struct{ attrs []any }

func (r rollback) Error() string {
	return fmt.Sprintf("the chain dropped a block at or below its confirmed head: %v", r.attrs)
}

// confirmedHead reads the block the chain's confirm tag names, finalized too when final, and the judged and also
// blocks, in one batch; an arbitrum_batch head then moves up to judged blocks (batchHead). Another block at the
// recorded head's height is a rollback once the node's own head has reached that height.
func (c *Chain) confirmedHead(ctx context.Context, judged, also []uint64, final bool) (heads, error) {
	var h heads
	var tag string
	var halted bool
	err := c.pool.QueryRow(ctx, `SELECT ch.confirm_tag, coalesce(cur.last_finalized_block, 0), cur.last_finalized_hash,
		cur.halted_at IS NOT NULL FROM chains ch LEFT JOIN chain_cursors cur ON cur.chain_id = ch.chain_id
		WHERE ch.chain_id = $1`, c.chainID).Scan(&tag, &h.recorded, &h.recordedHash, &halted)
	if err != nil {
		return h, fmt.Errorf("read chain %d confirmed head: %w", c.chainID, err)
	}
	if halted {
		return h, fmt.Errorf("chain %d: %w", c.chainID, chain.ErrHalted)
	}
	tags := []string{chain.HeadTag(tag)}
	if final && tags[0] != "finalized" {
		tags = append(tags, "finalized")
	}
	numbers := append(slices.Clip(also), judged...)
	if h.recordedHash != nil {
		numbers = append([]uint64{h.recorded}, numbers...) // first, so it shares the head's batch chunk
	}
	named, blocks, err := c.headers(ctx, tags, numbers)
	if err != nil {
		return h, err
	}
	h.confirmed, h.blocks = named[0], blocks
	if final {
		h.finalized = named[len(named)-1]
	}
	if tag == chain.ArbitrumBatch {
		h.confirmed = c.batchHead(ctx, h, judged)
	}
	// A node whose own head is below the recorded one may be on an older fork there: only a node past it shows a rollback.
	if h.recordedHash == nil || uint64(h.confirmed.Number) < h.recorded {
		return h, nil
	}
	at, ok := blocks[h.recorded]
	if !ok {
		return h, fmt.Errorf("read chain %d confirmed head %d: not found", c.chainID, h.recorded)
	}
	if now := hexutil.Encode(at.Hash[:]); now != *h.recordedHash {
		return h, rollback{attrs: []any{"height", h.recorded, "recorded", *h.recordedHash, "now", now}}
	}
	return h, nil
}

// halts counts a scan that saw a rollback; HaltAfter in a row halt the chain until ClearHalt or an
// operator clears it.
func (c *Chain) halts(ctx context.Context, recordedHash *string, err error) error {
	var seen rollback
	if !errors.As(err, &seen) {
		return err
	}
	if c.rollbacks++; c.rollbacks < HaltAfter {
		return fmt.Errorf("chain %d, scan %d of %d before a halt: %w", c.chainID, c.rollbacks, HaltAfter, err)
	}
	tag, haltErr := c.pool.Exec(ctx, `UPDATE chain_cursors SET halted_at = coalesce(halted_at, now())
		WHERE chain_id = $1 AND last_finalized_hash IS NOT DISTINCT FROM $2`, c.chainID, recordedHash)
	if haltErr != nil {
		return fmt.Errorf("halt chain %d: %w", c.chainID, haltErr)
	}
	if tag.RowsAffected() == 0 { // the fast scan moved the head since this scan read it: its answer judged an old one
		c.rollbacks = 0
		return fmt.Errorf("chain %d: %w", c.chainID, err)
	}
	slog.Error("ALERT chain rolled back below its confirmed head; booking and settling stopped",
		append(append([]any{"chain", c.chainID, "scans", HaltAfter}, seen.attrs...),
			"next", "follow the halt runbook in docs/backend/architecture.md#confirmed-head-and-halt")...)
	return fmt.Errorf("chain %d: %w", c.chainID, chain.ErrHalted)
}

// mined is a log a scan records: its transaction's and its block's hashes.
type mined struct{ tx, block string }

// remined finds logs whose transaction a confirmed row holds in another block, so that block was dropped; a log index
// counts across the whole block, so a copy can't be told by it. A row confirmed before an operator last cleared a halt
// was checked then: its transaction's logs are skipped with an ALERT and its row stays. Any other is a rollback.
func remined(ctx context.Context, tx pgx.Tx, chainID uint64, logs []mined) (map[string]bool, error) {
	blocks := map[string][]string{}
	for _, l := range logs {
		blocks[l.tx] = append(blocks[l.tx], l.block)
	}
	if len(blocks) == 0 {
		return nil, nil
	}
	rows, err := tx.Query(ctx, `SELECT r.tx_hash, r.block_hash, r.created_at <= coalesce(c.cleared_at, '-infinity')
		FROM (SELECT tx_hash, block_hash, created_at FROM chain_transfers
		      WHERE chain_id = $1 AND status = 'confirmed' AND tx_hash = ANY($2)
		    UNION ALL SELECT tx_hash, block_hash, created_at FROM wallet_transfers
		      WHERE chain_id = $1 AND status = 'confirmed' AND tx_hash = ANY($2)
		    UNION ALL SELECT tx_hash, block_hash, created_at FROM receiver_outflows
		      WHERE chain_id = $1 AND tx_hash = ANY($2)) r
		LEFT JOIN chain_cursors c ON c.chain_id = $1`, chainID, slices.Collect(maps.Keys(blocks)))
	if err != nil {
		return nil, fmt.Errorf("read chain %d confirmed transactions: %w", chainID, err)
	}
	type confirmed struct {
		Tx, Block string
		Reviewed  bool
	}
	found, err := pgx.CollectRows(rows, pgx.RowToStructByPos[confirmed])
	if err != nil {
		return nil, fmt.Errorf("read chain %d confirmed transactions: %w", chainID, err)
	}
	skip := map[string]bool{}
	for _, r := range found {
		for _, block := range blocks[r.Tx] {
			switch {
			case block == r.Block:
			case !r.Reviewed:
				return nil, rollback{attrs: []any{"tx", r.Tx, "recorded", r.Block, "now", block}}
			default:
				skip[r.Tx] = true
			}
		}
	}
	for hash := range skip {
		slog.Error("ALERT transaction mined again in another block after a cleared halt; skipped", "chain", chainID,
			"tx", hash)
	}
	return skip, nil
}

// start: a new chain begins at its confirmed head. ponytail: add a start block if invoices exist before enabling.
func (c *Chain) start(ctx context.Context) (uint64, error) {
	var from int64
	err := c.pool.QueryRow(ctx, `SELECT greatest(last_finalized_block + 1 - $2, 0) FROM chain_cursors WHERE chain_id = $1`,
		c.chainID, min(RescanDepth, c.span)).Scan(&from)
	if errors.Is(err, pgx.ErrNoRows) {
		h, err := c.confirmedHead(ctx, nil, nil, false)
		return uint64(h.confirmed.Number) + 1, err
	}
	if err != nil {
		return 0, fmt.Errorf("read chain %d cursor: %w", c.chainID, err)
	}
	return uint64(from), nil
}

// scanChunks log ranges at most per scan, so a long backlog is caught up over several scans.
var scanChunks uint64 = 20

// table is chain_transfers or wallet_transfers.
func (c *Chain) pending(ctx context.Context, table string) ([]pending, error) {
	rows, err := c.pool.Query(ctx, `SELECT id, block_number, block_hash, log_index FROM `+table+`
		WHERE chain_id = $1 AND status = 'detected'`, c.chainID)
	if err != nil {
		return nil, fmt.Errorf("read chain %d detected %s: %w", c.chainID, table, err)
	}
	defer rows.Close()
	var out []pending
	for rows.Next() {
		var p pending
		if err := rows.Scan(&p.id, &p.blockNumber, &p.blockHash, &p.logIndex); err != nil {
			return nil, fmt.Errorf("read chain %d detected %s: %w", c.chainID, table, err)
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

type walletLogKey struct {
	blockHash string
	index     uint64
	wallet    string
	direction string
}

// filterConfirmed drops logs already confirmed in Postgres at the exact same (block_hash, log_index) so their block
// headers are not re-read; detected rows and re-mined copies under another block hash are never skipped.
func (c *Chain) filterConfirmed(ctx context.Context, logs, walletLogs, outflowLogs []types.Log,
	w wallets) ([]types.Log, []types.Log, []types.Log, error) {
	if len(logs) == 0 && len(walletLogs) == 0 && len(outflowLogs) == 0 {
		return logs, walletLogs, outflowLogs, nil
	}
	blockHashes := func(ls []types.Log) []string {
		if len(ls) == 0 {
			return []string{}
		}
		seen := make(map[string]bool, len(ls))
		out := make([]string, 0, len(ls))
		for _, l := range ls {
			h := hexutil.Encode(l.BlockHash[:])
			if !seen[h] {
				seen[h] = true
				out = append(out, h)
			}
		}
		return out
	}
	rows, err := c.pool.Query(ctx, `
		SELECT 'd', block_hash, log_index, '', '' FROM chain_transfers
		WHERE chain_id = $1 AND status = 'confirmed' AND block_hash = ANY($2::text[])
		UNION ALL
		SELECT 'w', block_hash, log_index, wallet_address, direction FROM wallet_transfers
		WHERE chain_id = $1 AND status = 'confirmed' AND block_hash = ANY($3::text[])
		UNION ALL
		SELECT 'o', block_hash, log_index, '', '' FROM receiver_outflows
		WHERE chain_id = $1 AND block_hash = ANY($4::text[])
		GROUP BY block_hash, log_index
		HAVING bool_and(transfer_log_index IS NOT NULL OR kind = 'recovery' OR ledger_transaction_id IS NOT NULL)`,
		c.chainID, blockHashes(logs), blockHashes(walletLogs), blockHashes(outflowLogs))
	if err != nil {
		return nil, nil, nil, fmt.Errorf("read chain %d confirmed logs: %w", c.chainID, err)
	}
	defer rows.Close()
	confirmedDeposits := map[logKey]bool{}
	confirmedWallet := map[walletLogKey]bool{}
	confirmedOutflows := map[logKey]bool{}
	for rows.Next() {
		var kind, bh, wallet, dir string
		var idx uint64
		if err := rows.Scan(&kind, &bh, &idx, &wallet, &dir); err != nil {
			return nil, nil, nil, fmt.Errorf("read chain %d confirmed logs: %w", c.chainID, err)
		}
		switch kind {
		case "d":
			confirmedDeposits[logKey{bh, idx}] = true
		case "w":
			confirmedWallet[walletLogKey{bh, idx, wallet, dir}] = true
		case "o":
			confirmedOutflows[logKey{bh, idx}] = true
		}
	}
	if err := rows.Err(); err != nil {
		return nil, nil, nil, fmt.Errorf("read chain %d confirmed logs: %w", c.chainID, err)
	}
	if len(confirmedDeposits) > 0 {
		kept := make([]types.Log, 0, len(logs))
		for _, l := range logs {
			if !confirmedDeposits[logKey{hexutil.Encode(l.BlockHash[:]), uint64(l.Index)}] {
				kept = append(kept, l)
			}
		}
		logs = kept
	}
	if len(confirmedWallet) > 0 {
		kept := make([]types.Log, 0, len(walletLogs))
		for _, l := range walletLogs {
			if len(l.Topics) == 3 {
				bh, idx := hexutil.Encode(l.BlockHash[:]), uint64(l.Index)
				from, to := common.BytesToAddress(l.Topics[1].Bytes()), common.BytesToAddress(l.Topics[2].Bytes())
				hasSide, allConfirmed := false, true
				if w.addresses[from] {
					hasSide = true
					if !confirmedWallet[walletLogKey{bh, idx, hexutil.Encode(from[:]), "out"}] {
						allConfirmed = false
					}
				}
				if w.addresses[to] {
					hasSide = true
					if !confirmedWallet[walletLogKey{bh, idx, hexutil.Encode(to[:]), "in"}] {
						allConfirmed = false
					}
				}
				if hasSide && allConfirmed {
					continue
				}
			}
			kept = append(kept, l)
		}
		walletLogs = kept
	}
	if len(confirmedOutflows) > 0 {
		kept := make([]types.Log, 0, len(outflowLogs))
		for _, l := range outflowLogs {
			if !confirmedOutflows[logKey{hexutil.Encode(l.BlockHash[:]), uint64(l.Index)}] {
				kept = append(kept, l)
			}
		}
		outflowLogs = kept
	}
	return logs, walletLogs, outflowLogs, nil
}

// record marks reorged rows first, so a re-mined copy of one can be live.
func (c *Chain) record(ctx context.Context, reorged []int64, deposits []deposit, reorgedWallet []int64,
	transfers []walletTransfer, outflows []Outflow, deployed map[string]uint64, finalized, scanned header,
	recovery *recoveryProgress) error {
	tx, err := c.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("record chain %d scan: %w", c.chainID, err)
	}
	defer tx.Rollback(ctx)

	if _, err = tx.Exec(ctx, "UPDATE chain_transfers SET status = 'reorged' WHERE id = ANY($1) AND status = 'detected'",
		reorged); err != nil {
		return fmt.Errorf("mark chain %d reorged deposits: %w", c.chainID, err)
	}
	if _, err = tx.Exec(ctx, "UPDATE wallet_transfers SET status = 'reorged' WHERE id = ANY($1) AND status = 'detected'",
		reorgedWallet); err != nil {
		return fmt.Errorf("mark chain %d reorged wallet transfers: %w", c.chainID, err)
	}
	if err := c.insertDeposits(ctx, tx, deposits); err != nil {
		return err
	}
	if err := recordDeployTimes(ctx, tx, deployed); err != nil {
		return err
	}
	if err := RecordOutflows(ctx, tx, c.chainID, outflows); err != nil {
		return err
	}
	if err := c.recordWalletTransfers(ctx, tx, transfers); err != nil {
		return err
	}

	if recovery != nil {
		if recovery.next > recovery.target {
			_, err = tx.Exec(ctx, `UPDATE chain_recoveries SET completed_block = greatest(completed_block, $2),
				next_block = NULL, target_block = NULL, next_at = now() + interval '1 minute' WHERE chain_id = $1`,
				c.chainID, min(recovery.target, recovery.confirmed))
		} else {
			_, err = tx.Exec(ctx, "UPDATE chain_recoveries SET next_block = $2 WHERE chain_id = $1", c.chainID, recovery.next)
		}
		if err != nil {
			return fmt.Errorf("advance chain %d recovery: %w", c.chainID, err)
		}
		return tx.Commit(ctx)
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO chain_cursors (chain_id, last_scanned_block, last_finalized_block, last_finalized_time,
		    last_scanned_time, last_finalized_hash)
		VALUES ($1, $2, $3, $4, $5, $6)
		ON CONFLICT (chain_id) DO UPDATE
		SET last_scanned_block = greatest(excluded.last_scanned_block, chain_cursors.last_finalized_block),
		    last_scanned_time = CASE WHEN excluded.last_scanned_block >= chain_cursors.last_finalized_block
		        THEN excluded.last_scanned_time ELSE chain_cursors.last_finalized_time END,
		    last_finalized_block = greatest(chain_cursors.last_finalized_block, excluded.last_finalized_block),
		    last_finalized_time = CASE WHEN excluded.last_finalized_block >= chain_cursors.last_finalized_block
		        THEN excluded.last_finalized_time ELSE chain_cursors.last_finalized_time END,
		    last_finalized_hash = CASE WHEN excluded.last_finalized_block >= chain_cursors.last_finalized_block
		        THEN excluded.last_finalized_hash ELSE chain_cursors.last_finalized_hash END,
		    updated_at = now()`, c.chainID, uint64(scanned.Number), uint64(finalized.Number), uint64(finalized.Timestamp),
		uint64(scanned.Timestamp), hexutil.Encode(finalized.Hash[:]))
	if err != nil {
		return fmt.Errorf("move chain %d cursor: %w", c.chainID, err)
	}
	return tx.Commit(ctx)
}
