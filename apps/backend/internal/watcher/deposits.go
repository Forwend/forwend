package watcher

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"math/big"
	"strings"
	"time"

	"github.com/ethereum/go-ethereum"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/forwend/forwend/apps/backend/internal/address"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

type receiver struct {
	invoiceID, token string
	finalOnly        bool // confirms only at finalized
}

// finalOnlyFrom tokens or more confirm only at finalized: every token is a USD stablecoin at 1:1 (D-75).
const finalOnlyFrom = 10_000

// finalOnlySQL is whether invoice option i confirms only at finalized.
var finalOnlySQL = fmt.Sprintf(`i.amount >= %d * 10::numeric ^ (SELECT tk.decimals FROM tokens tk
	WHERE tk.chain_id = i.chain_id AND tk.contract = i.token_contract)`, finalOnlyFrom)

// finalOnly: a log pays an invoice option that confirms only at finalized, so its scan reads finalized too.
func finalOnly(logs []types.Log, invoices map[common.Address]receiver) bool {
	for _, l := range logs {
		if invoices[common.BytesToAddress(l.Topics[2].Bytes())].finalOnly {
			return true
		}
	}
	return false
}

type deposit struct {
	invoiceID, token        string
	txHash, blockHash, from string
	to                      string
	logIndex, blockNumber   uint64
	blockTime               uint64
	amount                  *big.Int
	final                   bool
	finalized               uint64 // the confirmed head in the scan that saw it
}

// depositsOf confirms a deposit at or below head, and one of a final-only option also at or below finalized.
func depositsOf(logs []types.Log, headers map[uint64]header, invoices map[common.Address]receiver,
	head, finalized uint64) ([]deposit, map[logKey]bool) {
	var deposits []deposit
	seen := map[logKey]bool{}
	for _, l := range logs {
		h, ok := headers[l.BlockNumber]
		if !ok || h.Hash != l.BlockHash {
			continue // this node's view moved since eth_getLogs; the next scan sees it again
		}
		inv := invoices[common.BytesToAddress(l.Topics[2].Bytes())]
		d := deposit{
			// The emitting contract, not the invoice's token: the foreign key then also rejects a mismatch.
			invoiceID: inv.invoiceID, token: hexutil.Encode(l.Address[:]), txHash: hexutil.Encode(l.TxHash[:]),
			blockHash: hexutil.Encode(l.BlockHash[:]), from: hexutil.Encode(l.Topics[1][12:]),
			to: hexutil.Encode(l.Topics[2][12:]), logIndex: uint64(l.Index), blockNumber: l.BlockNumber,
			blockTime: uint64(h.Timestamp), amount: new(big.Int).SetBytes(l.Data),
			final: l.BlockNumber <= head && (!inv.finalOnly || l.BlockNumber <= finalized), finalized: head,
		}
		deposits = append(deposits, d)
		seen[logKey{d.blockHash, d.logIndex}] = true
	}
	return deposits, seen
}

// A confirmed row may be booked and never changes; a reorged one comes back if its block is canonical again.
func (c *Chain) insertDeposits(ctx context.Context, tx pgx.Tx, deposits []deposit) error {
	if len(deposits) == 0 {
		return nil
	}
	logs := make([]mined, len(deposits))
	for i, d := range deposits {
		logs[i] = mined{d.txHash, d.blockHash}
	}
	skip, err := remined(ctx, tx, c.chainID, logs)
	if err != nil {
		return err
	}
	// Deduplicate by (block_hash, log_index): a single ON CONFLICT DO UPDATE statement cannot touch a row twice.
	seenBlockLog := make(map[logKey]bool, len(deposits))
	candidates := make([]deposit, 0, len(deposits))
	for _, d := range deposits {
		if skip[d.txHash] {
			continue
		}
		key := logKey{d.blockHash, d.logIndex}
		if seenBlockLog[key] {
			continue
		}
		seenBlockLog[key] = true
		candidates = append(candidates, d)
	}
	if len(candidates) == 0 {
		return nil
	}

	type liveKey struct {
		txHash   string
		logIndex uint64
	}
	txHashes := make([]string, len(candidates))
	logIndexes := make([]int64, len(candidates))
	for i, d := range candidates {
		txHashes[i], logIndexes[i] = d.txHash, int64(d.logIndex)
	}
	rows, err := tx.Query(ctx, `SELECT tx_hash, log_index, block_hash FROM chain_transfers
		WHERE chain_id = $1 AND status <> 'reorged'
		  AND (tx_hash, log_index) IN (SELECT * FROM unnest($2::text[], $3::bigint[]))`,
		c.chainID, txHashes, logIndexes)
	if err != nil {
		return fmt.Errorf("read chain %d live deposits: %w", c.chainID, err)
	}
	liveBlock := map[liveKey]string{}
	for rows.Next() {
		var txHash, blockHash string
		var logIndex uint64
		if err := rows.Scan(&txHash, &logIndex, &blockHash); err != nil {
			rows.Close()
			return fmt.Errorf("read chain %d live deposits: %w", c.chainID, err)
		}
		liveBlock[liveKey{txHash, logIndex}] = blockHash
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return fmt.Errorf("read chain %d live deposits: %w", c.chainID, err)
	}

	ready := make([]deposit, 0, len(candidates))
	for _, d := range candidates {
		k := liveKey{d.txHash, d.logIndex}
		if existing, ok := liveBlock[k]; ok && existing != d.blockHash {
			// The same transaction under another block: one bad node must not stop the scan; an operator decides.
			slog.Error("ALERT deposit recorded under another block was mined again; skipped", "chain", c.chainID,
				"tx", d.txHash, "log", d.logIndex, "block", d.blockHash)
			continue
		}
		liveBlock[k] = d.blockHash
		ready = append(ready, d)
	}
	if len(ready) == 0 {
		return nil
	}

	n := len(ready)
	tokens := make([]string, n)
	invoiceIDs := make([]string, n)
	readyTxHashes := make([]string, n)
	readyLogIndexes := make([]int64, n)
	blockHashes := make([]string, n)
	blockNumbers := make([]int64, n)
	blockTimes := make([]int64, n)
	froms := make([]string, n)
	tos := make([]string, n)
	amounts := make([]string, n)
	statuses := make([]string, n)
	finalizedBlocks := make([]int64, n)
	for i, d := range ready {
		status := "detected"
		if d.final {
			status = "confirmed"
		}
		tokens[i] = d.token
		invoiceIDs[i] = d.invoiceID
		readyTxHashes[i] = d.txHash
		readyLogIndexes[i] = int64(d.logIndex)
		blockHashes[i] = d.blockHash
		blockNumbers[i] = int64(d.blockNumber)
		blockTimes[i] = int64(d.blockTime)
		froms[i] = d.from
		tos[i] = d.to
		amounts[i] = d.amount.String()
		statuses[i] = status
		finalizedBlocks[i] = int64(d.finalized)
	}

	// One savepoint guards the whole bulk insert against a concurrent live_log conflict without subxid overflow.
	bulk, err := tx.Begin(ctx)
	if err != nil {
		return fmt.Errorf("record chain %d deposits: %w", c.chainID, err)
	}
	_, err = bulk.Exec(ctx, `
		INSERT INTO chain_transfers (chain_id, chain_family, token_contract, invoice_id, tx_hash, log_index,
		    block_hash, block_number, block_time, from_address, to_address, amount, status, detected_finalized_block)
		SELECT $1, 'evm', u.token, u.invoice_id, u.tx_hash, u.log_index, u.block_hash, u.block_number, u.block_time,
		    u.from_address, u.to_address, u.amount::numeric, u.status, u.finalized
		FROM unnest($2::text[], $3::text[], $4::text[], $5::bigint[], $6::text[], $7::bigint[], $8::bigint[],
		    $9::text[], $10::text[], $11::text[], $12::text[], $13::bigint[])
		    AS u(token, invoice_id, tx_hash, log_index, block_hash, block_number, block_time,
		         from_address, to_address, amount, status, finalized)
		ON CONFLICT (chain_id, block_hash, log_index) DO UPDATE SET status = excluded.status
		WHERE chain_transfers.status <> 'confirmed' AND chain_transfers.status <> excluded.status`,
		c.chainID, tokens, invoiceIDs, readyTxHashes, readyLogIndexes, blockHashes, blockNumbers, blockTimes,
		froms, tos, amounts, statuses, finalizedBlocks)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.ConstraintName == "chain_transfers_live_log" {
		_ = bulk.Rollback(ctx)
		return c.insertDepositsOneByOne(ctx, tx, ready)
	}
	if err == nil {
		err = bulk.Commit(ctx)
	}
	if err != nil {
		_ = bulk.Rollback(ctx)
		return fmt.Errorf("record chain %d deposits: %w", c.chainID, err)
	}
	return nil
}

func (c *Chain) insertDepositsOneByOne(ctx context.Context, tx pgx.Tx, deposits []deposit) error {
	for _, d := range deposits {
		status := "detected"
		if d.final {
			status = "confirmed"
		}
		row, err := tx.Begin(ctx)
		if err != nil {
			return fmt.Errorf("record chain %d deposit %s/%d: %w", c.chainID, d.txHash, d.logIndex, err)
		}
		_, err = row.Exec(ctx, `
			INSERT INTO chain_transfers (chain_id, chain_family, token_contract, invoice_id, tx_hash, log_index,
			    block_hash, block_number, block_time, from_address, to_address, amount, status, detected_finalized_block)
			VALUES ($1, 'evm', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
			ON CONFLICT (chain_id, block_hash, log_index) DO UPDATE SET status = excluded.status
			WHERE chain_transfers.status <> 'confirmed' AND chain_transfers.status <> excluded.status`,
			c.chainID, d.token, d.invoiceID, d.txHash, d.logIndex, d.blockHash, d.blockNumber, d.blockTime,
			d.from, d.to, d.amount.String(), status, d.finalized)
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.ConstraintName == "chain_transfers_live_log" {
			_ = row.Rollback(ctx)
			slog.Error("ALERT deposit recorded under another block was mined again; skipped", "chain", c.chainID,
				"tx", d.txHash, "log", d.logIndex, "block", d.blockHash)
			continue
		}
		if err == nil {
			err = row.Commit(ctx)
		}
		if err != nil {
			_ = row.Rollback(ctx)
			return fmt.Errorf("record chain %d deposit %s/%d: %w", c.chainID, d.txHash, d.logIndex, err)
		}
	}
	return nil
}

func (c *Chain) invoices(ctx context.Context) (map[common.Address]receiver, error) {
	// Past address.MaxHold after the settle deadline only the refund authority moves the money: not watching those
	// keeps topic lists bounded. One with a detected deposit stays, or it would hold every scan's start for good.
	out, err := receiversOf(c.pool.Query(ctx, `SELECT i.receive_address, i.id, i.token_contract, `+finalOnlySQL+`
		FROM invoices i WHERE i.chain_id = $1 AND i.settle_deadline > extract(epoch FROM now())::bigint - $2
		UNION ALL SELECT i.receive_address, i.id, i.token_contract, `+finalOnlySQL+` FROM invoices i
		WHERE i.chain_id = $1 AND i.settle_deadline <= extract(epoch FROM now())::bigint - $2
		  AND i.id IN (SELECT invoice_id FROM chain_transfers WHERE status = 'detected')`,
		c.chainID, int64(watchedAfterDeadline/time.Second)))
	if err != nil {
		return nil, fmt.Errorf("read chain %d invoices: %w", c.chainID, err)
	}
	return out, nil
}

func receiversOf(rows pgx.Rows, err error) (map[common.Address]receiver, error) {
	if err != nil {
		return nil, err
	}
	out := map[common.Address]receiver{}
	var addr string
	var r receiver
	_, err = pgx.ForEachRow(rows, []any{&addr, &r.invoiceID, &r.token, &r.finalOnly}, func() error {
		out[common.HexToAddress(addr)] = r
		return nil
	})
	return out, err
}

var watchedAfterDeadline = address.MaxHold

// mayHoldMoneySQL is ledger.MayHoldMoneySQL (a test keeps them equal): the ledger's tests run the watcher.
const mayHoldMoneySQL = `refund_status IN ('held', 'refund_pending') OR (settlement_status <> 'settled' AND payment_status IN ('detected', 'partially_paid', 'paid'))`

// holding adds receivers past the watch window that still hold booked money: the refund authority may move it.
func (c *Chain) holding(ctx context.Context, invoices map[common.Address]receiver) (map[common.Address]receiver, error) {
	out, err := receiversOf(c.pool.Query(ctx, `SELECT receive_address, id, token_contract, `+finalOnlySQL+` FROM invoices i
		WHERE chain_id = $1 AND settle_deadline <= extract(epoch FROM now())::bigint - $2
		  AND (`+mayHoldMoneySQL+`)
		  AND (SELECT coalesce(sum(e.amount), 0) FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.transaction_id
		       WHERE t.invoice_id = i.id AND e.account = 'receiver') > 0`,
		c.chainID, int64(watchedAfterDeadline/time.Second)))
	if err != nil {
		return nil, fmt.Errorf("read chain %d receivers holding money: %w", c.chainID, err)
	}
	maps.Copy(out, invoices)
	return out, nil
}

func (c *Chain) logs(ctx context.Context, lo, hi uint64, invoices map[common.Address]receiver) ([]types.Log, error) {
	tokens := map[common.Address]bool{}
	var receivers []common.Hash
	for addr, inv := range invoices {
		tokens[common.HexToAddress(inv.token)] = true
		receivers = append(receivers, common.BytesToHash(addr.Bytes()))
	}
	if tokens[arcUSDC] {
		tokens[ArcEmitter] = true // Arc USDC sent as the native coin logs only there
	}
	var tokenList []common.Address
	for t := range tokens {
		tokenList = append(tokenList, t)
	}
	var logs []types.Log
	for _, part := range parts(receivers) {
		found, err := c.filterLogs(ctx, ethereum.FilterQuery{
			FromBlock: new(big.Int).SetUint64(lo), ToBlock: new(big.Int).SetUint64(hi),
			Addresses: tokenList, Topics: [][]common.Hash{{chain.TransferTopic}, nil, part},
		})
		if err != nil {
			return nil, fmt.Errorf("read chain %d logs %d-%d: %w", c.chainID, lo, hi, err)
		}
		logs = append(logs, found...)
	}
	logs, err := c.arcTwins(ctx, "chain_transfers", invoiceLogs(logs, invoices))
	return nativeSends(logs), err
}

// invoiceLogs keeps non-zero Transfer logs of each invoice's own token to its receive address, plus Arc system logs.
func invoiceLogs(logs []types.Log, invoices map[common.Address]receiver) []types.Log {
	var out []types.Log
	for _, l := range logs {
		if l.Removed || len(l.Topics) != 3 || l.Topics[0] != chain.TransferTopic || len(l.Data) != 32 ||
			new(big.Int).SetBytes(l.Data).Sign() == 0 {
			continue
		}
		inv, ok := invoices[common.BytesToAddress(l.Topics[2].Bytes())]
		// Only the invoice's own token counts: anyone can emit Transfer from a look-alike contract.
		if ok && (strings.EqualFold(l.Address.Hex(), inv.token) || l.Address == ArcEmitter && common.HexToAddress(inv.token) == arcUSDC) {
			out = append(out, l)
		}
	}
	return out
}
