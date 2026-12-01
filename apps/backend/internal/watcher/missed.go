package watcher

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/core/types"
)

var (
	ErrNoDeposit = errors.New("that transaction pays none of these receive addresses in its own token")
	ErrNotFinal  = errors.New("that transaction's block is not confirmed yet: try again later")
)

// RecordDeposits records a missed deposit from its receipt under the scan's checks; one already confirmed stays.
func (c *Chain) RecordDeposits(ctx context.Context, txHash common.Hash, invoiceIDs []string) (int64, error) {
	invoices, err := receiversOf(c.pool.Query(ctx, `SELECT i.receive_address, i.id, i.token_contract, `+finalOnlySQL+`
		FROM invoices i WHERE i.chain_id = $1 AND i.id = ANY($2)`, c.chainID, invoiceIDs))
	if err != nil {
		return 0, fmt.Errorf("read chain %d invoices: %w", c.chainID, err)
	}
	// Only the logs: go-ethereum can't decode every chain's receipts.
	var receipt *struct {
		Logs []types.Log `json:"logs"`
	}
	if err := c.rpc.CallContext(ctx, &receipt, "eth_getTransactionReceipt", txHash); err != nil {
		return 0, fmt.Errorf("read chain %d receipt %s: %w", c.chainID, txHash, err)
	}
	if receipt == nil {
		return 0, ErrNoDeposit
	}
	logs := nativeSends(invoiceLogs(receipt.Logs, invoices))
	if len(logs) == 0 {
		return 0, ErrNoDeposit
	}
	h, err := c.confirmedHead(ctx, []uint64{logs[0].BlockNumber}, nil, finalOnly(logs, invoices))
	if err != nil {
		return 0, err
	}
	deposits, _ := depositsOf(logs, h.blocks, invoices, min(uint64(h.confirmed.Number), h.recorded), uint64(h.finalized.Number))
	if len(deposits) != len(logs) || slices.ContainsFunc(deposits, func(d deposit) bool { return !d.final }) {
		return 0, ErrNotFinal
	}
	tx, err := c.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)
	confirmed := func() (n int64, err error) {
		err = tx.QueryRow(ctx, `SELECT count(*) FROM chain_transfers WHERE chain_id = $1 AND tx_hash = $2
			AND status = 'confirmed'`, c.chainID, deposits[0].txHash).Scan(&n)
		return n, err
	}
	before, err := confirmed()
	if err != nil {
		return 0, err
	}
	if err := c.insertDeposits(ctx, tx, deposits); err != nil {
		return 0, err
	}
	after, err := confirmed()
	if err != nil {
		return 0, err
	}
	return after - before, tx.Commit(ctx)
}
