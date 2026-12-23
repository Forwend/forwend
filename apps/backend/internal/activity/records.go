package activity

import (
	"context"
	"errors"
	"fmt"
	"math/big"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/invoice"
	"github.com/jackc/pgx/v5"
)

// Transfer classes. Money in that Forwend can't match is income.
const (
	ClassInvoice          = "invoice"
	ClassPayment          = "payment"
	ClassPaymentException = "payment_exception"
	ClassAgentPayment     = "agent_payment"
	ClassOwnTransfer      = "own_transfer"
	ClassSent             = "sent"
	ClassIncome           = "income"
	ClassRefund           = "refund"
)

type TransferInvoice struct {
	ID         string
	Number     int64
	ClientName string
}

type TransferPayment struct {
	ID              string
	DocumentKind    invoice.DocumentKind
	PolicyException string
	Unreconciled    bool
	Fees            *big.Int // paid out before settling; nil if none
}

// pow10Table holds 10^d for common token decimals so USDValue doesn't compute Exp per cell.
var pow10Table = func() [19]*big.Int {
	var t [19]*big.Int
	t[0] = big.NewInt(1)
	ten := big.NewInt(10)
	for i := 1; i < len(t); i++ {
		t[i] = new(big.Int).Mul(t[i-1], ten)
	}
	return t
}()

func pow10(decimals int) *big.Int {
	if decimals >= 0 && decimals < len(pow10Table) {
		return pow10Table[decimals]
	}
	return new(big.Int).Exp(big.NewInt(10), big.NewInt(int64(decimals)), nil)
}

// USDValue counts 1 USD per USD stablecoin.
func (t Transfer) USDValue() *big.Rat {
	return new(big.Rat).SetFrac(t.Amount, pow10(t.Decimals))
}

// RecordsValue uses the latest ECB rate within 7 days up to the transfer's UTC day, rounded half up.
func (t Transfer) RecordsValue() (amount string, day time.Time, ok bool) {
	if t.RecordsCurrency == "" || t.fx == nil {
		return "", time.Time{}, false
	}
	v := t.USDValue()
	v.Quo(v, t.fx.usd)
	// FloatString rounds halves away from zero, which for a value at or above 0 is half up.
	return v.Mul(v, t.fx.cur).FloatString(invoice.AgreedCurrencies[t.RecordsCurrency]), t.fx.day, true
}

// Classification is one of the Class constants, or a label the user once saved: own_transfer, refund or other.
func (t Transfer) Classification() string {
	switch {
	case t.Payment != nil && (t.Payment.PolicyException != "" || t.Payment.Unreconciled):
		if t.Label != "" {
			return t.Label
		}
		return ClassPaymentException
	case t.Invoice != nil:
		return ClassInvoice
	case t.Payment != nil:
		return ClassPayment
	case t.agent:
		return ClassAgentPayment
	case t.own:
		return ClassOwnTransfer
	case t.Direction == "out":
		return ClassSent
	case t.Label != "":
		return t.Label
	case t.refund:
		return ClassRefund
	default:
		return ClassIncome
	}
}

// MaxExportRows bounds one export: anyone can send dust to a wallet, and each transfer is recorded.
const MaxExportRows = 10000

var ErrTooMany = errors.New("too many transactions in the period")

// ExportTransfers reads [from, to) from one snapshot, newest first; the caller has checked access.
func (s *Service) ExportTransfers(ctx context.Context, profileID string, from, to time.Time, header func(string) error, fn func(Transfer) error) error {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return fmt.Errorf("open wallet export snapshot: %w", err)
	}
	defer tx.Rollback(ctx)
	var currency string
	if err := tx.QueryRow(ctx, "SELECT coalesce(records_currency, '') FROM profiles WHERE id = $1", profileID).Scan(&currency); err != nil {
		return fmt.Errorf("read export currency: %w", err)
	}
	var tooMany bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM wallet_transfers t
      JOIN profile_wallets w ON w.chain_family = t.chain_family AND w.address = t.wallet_address
      WHERE w.profile_id = $1 AND t.status <> 'reorged' AND t.block_time >= $2 AND t.block_time < $3
        AND `+inMode("t.chain_id")+` AND `+notFee+`
      OFFSET $4 LIMIT 1)`, profileID, from.Unix(), to.Unix(), MaxExportRows).Scan(&tooMany); err != nil {
		return fmt.Errorf("count wallet export rows: %w", err)
	}
	if tooMany {
		return ErrTooMany
	}
	rows, err := tx.Query(ctx, transferSQL+` AND t.block_time >= $2 AND t.block_time < $3
        ORDER BY t.block_time DESC, t.id DESC LIMIT $4`, profileID, from.Unix(), to.Unix(), MaxExportRows+1)
	if err != nil {
		return fmt.Errorf("read wallet transfers: %w", err)
	}
	defer rows.Close()
	if err := header(currency); err != nil {
		return err
	}
	for n := 1; rows.Next(); n++ {
		if n > MaxExportRows {
			return ErrTooMany
		}
		t, err := scanTransfer(rows)
		if err != nil {
			return fmt.Errorf("read wallet transfers: %w", err)
		}
		if err := fn(t); err != nil {
			return err
		}
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("read wallet transfers: %w", err)
	}
	return tx.Commit(ctx)
}

func (s *Service) RecordsCurrency(ctx context.Context, profileID string) (string, error) {
	var currency string
	if err := s.pool.QueryRow(ctx, "SELECT coalesce(records_currency, '') FROM profiles WHERE id = $1", profileID).
		Scan(&currency); err != nil {
		return "", fmt.Errorf("read records currency: %w", err)
	}
	return currency, nil
}

// SetRecordsCurrency refuses USD, which every record has already; "" clears it.
func (s *Service) SetRecordsCurrency(ctx context.Context, profileID, currency string) error {
	if _, ok := invoice.AgreedCurrencies[currency]; currency != "" && (!ok || currency == "USD") {
		return fmt.Errorf("%w: currency must be EUR or a currency the ECB publishes a rate for, other than USD", ErrInvalid)
	}
	if _, err := s.pool.Exec(ctx, "UPDATE profiles SET records_currency = NULLIF($2, '') WHERE id = $1", profileID,
		currency); err != nil {
		return fmt.Errorf("save records currency: %w", err)
	}
	return nil
}
