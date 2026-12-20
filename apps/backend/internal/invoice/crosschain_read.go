package invoice

import (
	"context"
	"encoding/json"
	"fmt"
	"math/big"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/intents"
)

// CrossChainPayment is the newest quote 1Click saw a deposit for, else the newest one.
type CrossChainPayment struct {
	QuoteID, OptionID, Asset, Blockchain, Symbol, CoingeckoID, DepositAddress, RefundTo, Status, RefundReason string
	Decimals                                                                                                  int
	AmountIn, MinAmountIn, AmountOut, Deposited, Delivered, Refunded                                          *big.Int
	ShownUntil, Deadline, CreatedAt                                                                           time.Time
	DepositSeenAt, ConvertedAt                                                                                *time.Time
	OriginTxs, DestinationTxs                                                                                 []intents.Tx
	Signed                                                                                                    []byte // 1Click's answer, for the pay page's check
}

func readCrossChain(ctx context.Context, db paymentReader, mainID string) (*CrossChainPayment, error) {
	found, err := readCrossChainFor(ctx, db, []string{mainID}, false)
	return found[mainID], err
}

// readCrossChainFor maps main invoice id to its shown quote; paying keeps only deposits that pay the invoice.
func readCrossChainFor(ctx context.Context, db paymentReader, mainIDs []string, paying bool) (map[string]*CrossChainPayment, error) {
	rows, err := db.Query(ctx, `SELECT DISTINCT ON (q.invoice_id) q.invoice_id, q.id::text, q.option_id, q.origin_asset,
		    q.origin_blockchain, q.origin_symbol, coalesce(t.coingecko_id, ''), q.origin_decimals, q.deposit_address,
		    q.refund_to, q.status, q.amount_in::text, q.min_amount_in::text, q.amount_out::text,
		    q.deposited_amount::text, q.delivered_amount::text, q.refunded_amount::text, q.refund_reason,
		    q.shown_until, q.deadline, q.created_at, q.deposit_seen_at, q.converted_at, q.origin_txs, q.destination_txs, q.signed
		FROM crosschain_quotes q LEFT JOIN intents_tokens t ON t.asset_id = q.origin_asset
		WHERE q.invoice_id = ANY($1::text[]) AND (NOT $2 OR (q.status IN ('KNOWN_DEPOSIT_TX', 'PROCESSING', 'SUCCESS')
		      AND q.option_id = coalesce((SELECT m.chosen_id FROM invoices m WHERE m.id = q.invoice_id), q.option_id)))
		ORDER BY q.invoice_id, q.deposit_seen_at IS NOT NULL DESC, q.created_at DESC`, mainIDs, paying)
	if err != nil {
		return nil, fmt.Errorf("read cross-chain quotes: %w", err)
	}
	defer rows.Close()
	found := map[string]*CrossChainPayment{}
	for rows.Next() {
		var c CrossChainPayment
		var main, in, minIn, out string
		var deposited, delivered, refunded, reason *string
		var origin, destination, signed []byte
		if err := rows.Scan(&main, &c.QuoteID, &c.OptionID, &c.Asset, &c.Blockchain, &c.Symbol, &c.CoingeckoID, &c.Decimals,
			&c.DepositAddress, &c.RefundTo, &c.Status, &in, &minIn, &out, &deposited, &delivered, &refunded, &reason,
			&c.ShownUntil, &c.Deadline, &c.CreatedAt, &c.DepositSeenAt, &c.ConvertedAt, &origin, &destination, &signed); err != nil {
			return nil, fmt.Errorf("read cross-chain quotes: %w", err)
		}
		c.AmountIn, _ = new(big.Int).SetString(in, 10)
		c.MinAmountIn, _ = new(big.Int).SetString(minIn, 10)
		c.AmountOut, _ = new(big.Int).SetString(out, 10)
		c.Deposited, c.Delivered, c.Refunded = bigOrNil(deposited), bigOrNil(delivered), bigOrNil(refunded)
		if reason != nil {
			c.RefundReason = *reason
		}
		if err := json.Unmarshal(origin, &c.OriginTxs); err != nil {
			return nil, fmt.Errorf("read cross-chain transactions: %w", err)
		}
		if err := json.Unmarshal(destination, &c.DestinationTxs); err != nil {
			return nil, fmt.Errorf("read cross-chain transactions: %w", err)
		}
		c.Signed = signed
		c.ShownUntil, c.Deadline, c.CreatedAt = c.ShownUntil.UTC(), c.Deadline.UTC(), c.CreatedAt.UTC()
		found[main] = &c
	}
	return found, rows.Err()
}

func bigOrNil(s *string) *big.Int {
	if s == nil {
		return nil
	}
	n, _ := new(big.Int).SetString(*s, 10)
	return n
}
