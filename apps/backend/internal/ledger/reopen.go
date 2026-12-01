package ledger

import (
	"context"
	"errors"
	"fmt"
	"math/big"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/history"
	"github.com/jackc/pgx/v5"
)

// Reopen gives held money back to the creator, each part naming its transfer; the caller holds the invoice's rows.
func Reopen(ctx context.Context, tx pgx.Tx, option string, until int64) error {
	if err := NotHalted(ctx, tx, option); err != nil {
		return fmt.Errorf("%w: %w", ErrReconciliationPending, err)
	}
	ready, err := ReopenReady(ctx, tx, option)
	if err != nil {
		return err
	}
	if !ready {
		return ErrReconciliationPending
	}
	if err := ensureNoReturnedFunds(ctx, tx, option); err != nil {
		return err
	}
	var amountText string
	if err := tx.QueryRow(ctx, "SELECT amount::text FROM invoices WHERE id = $1", option).Scan(&amountText); err != nil {
		return fmt.Errorf("read invoice %s amount: %w", option, err)
	}
	left, _ := new(big.Int).SetString(amountText, 10)
	// A deposit's held part is net of what a choice already gave the creator (chosen).
	rows, err := tx.Query(ctx, `SELECT x.chain_transfer_id, (-sum(e.amount))::text
		FROM ledger_transactions x JOIN ledger_entries e ON e.transaction_id = x.id AND e.account = 'payer_held'
		LEFT JOIN chain_transfers t ON t.id = x.chain_transfer_id
		WHERE x.invoice_id = $1 AND x.kind IN ('expiry', 'deposit', 'chosen')
		GROUP BY x.chain_transfer_id, t.block_number, t.log_index HAVING sum(e.amount) < 0
		ORDER BY t.block_number NULLS FIRST, t.log_index`, option)
	if err != nil {
		return fmt.Errorf("read invoice %s held: %w", option, err)
	}
	type held struct {
		Transfer *int64
		Amount   string
	}
	parts, err := pgx.CollectRows(rows, pgx.RowToStructByPos[held])
	if err != nil {
		return fmt.Errorf("read invoice %s held: %w", option, err)
	}
	for _, p := range parts {
		move, _ := new(big.Int).SetString(p.Amount, 10)
		if move.Cmp(left) > 0 {
			move.Set(left)
		}
		if move.Sign() <= 0 {
			break
		}
		if _, err := book(ctx, tx, option, "reopen", p.Transfer, new(big.Int), move, new(big.Int).Neg(move)); err != nil {
			return err
		}
		left.Sub(left, move)
	}
	stillHeld, err := accountBalance(ctx, tx, option, "payer_held")
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE invoices SET payment_status = 'partially_paid', reopened_until = $2,
		refund_status = CASE WHEN $3 THEN 'held' ELSE 'none' END WHERE id = $1`,
		option, until, stillHeld.Sign() != 0); err != nil {
		return fmt.Errorf("reopen invoice %s: %w", option, err)
	}
	return history.Add(ctx, tx, option, history.Reopened, history.Owner,
		history.Data{Until: time.Unix(until, 0).UTC().Format(time.RFC3339)})
}

var ErrReconciliationPending = errors.New("payment evidence is still being reconciled")

// ReopenReady: every movement is booked and the ledger explains the balance, so the held money is all there is.
func ReopenReady(ctx context.Context, db interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, invoiceID string) (bool, error) {
	var ready bool
	err := db.QueryRow(ctx, `SELECT NOT EXISTS (SELECT 1 FROM chain_transfers d WHERE d.invoice_id = $1 AND d.status = 'detected')
  AND NOT (`+UnreconciledSQL("$1")+`)`, invoiceID).Scan(&ready)
	return ready, err
}

func ensureNoReturnedFunds(ctx context.Context, tx pgx.Tx, invoiceID string) error {
	var returned bool
	err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM receiver_outflows WHERE invoice_id = $1 AND kind IN ('refund','settlement'))`, invoiceID).Scan(&returned)
	if err != nil {
		return err
	}
	if returned {
		return errors.New("confirmed return prevents reopening")
	}
	return nil
}
