package invoice

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math/big"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/history"
	"github.com/forwend/forwend/apps/backend/internal/intents"
	"github.com/forwend/forwend/apps/backend/internal/ledger"
	"github.com/jackc/pgx/v5"
)

const (
	trackConverting = 10 * time.Second
	trackWaiting    = 30 * time.Second
	trackLate       = 2 * time.Minute
	trackIdle       = 5 * time.Minute
	trackAfter      = time.Hour // past the deadline, or the conversion for a late refund
	trackCold       = 30 * time.Minute
	trackRetry      = time.Minute
	// By then 1Click refunded any deposit, and an address it never knew (404) would be read for ever.
	trackGiveUp = 7 * 24 * time.Hour
	// ponytail: one worker, about 25 reads a second; seen deposits go first. Shard rounds when more.
	trackBatch   = 64
	trackReaders = 8
	trackTimeout = 5 * time.Second
)

// ConvertingSQL: 1Click holds a deposit for invoice $1 (even short); it lapses an hour on, so a stuck quote can't block.
const ConvertingSQL = `EXISTS (SELECT 1 FROM crosschain_quotes c WHERE c.invoice_id = $1
	AND c.status IN ('KNOWN_DEPOSIT_TX', 'INCOMPLETE_DEPOSIT', 'PROCESSING', 'SUCCESS')
	AND greatest(c.deadline, c.deposit_seen_at) > now() - interval '1 hour'
	AND NOT (c.status = 'SUCCESS' AND ` + DeliveredSQL + `))`

// moneySeenSQL is true once main invoice $1 has money seen: a deposit that chooses an option, or one 1Click converts.
const moneySeenSQL = ledger.ChoosingSeenSQL + " OR " + ConvertingSQL

// DeliveredSQL: a Base transfer in a tx 1Click names, or one of at least amount_out made after the quote.
const DeliveredSQL = `EXISTS (SELECT 1 FROM chain_transfers t WHERE t.invoice_id = c.option_id AND t.status <> 'reorged'
	AND (t.tx_hash IN (SELECT lower(d->>'hash') FROM jsonb_array_elements(c.destination_txs) d)
	     OR t.amount >= c.amount_out AND t.created_at >= c.created_at))`

type trackedQuote struct {
	id, invoiceID, optionID, origin, address, status string
	deposited, delivered, refundedText, refundReason string
	originTxs, destinationTxs                        []intents.Tx
	shownUntil, deadline, addressDeadline            time.Time
	depositSeenAt, convertedAt                       *time.Time
	refunded, amountOut                              *big.Int
}

type trackDelay struct {
	needed      bool
	id          string
	next        *time.Time
	guardStatus string
}

// TrackCrossChain keeps 1Click's quote statuses; it decides nothing about money: paid comes only from Base.
func (s *Service) TrackCrossChain(ctx context.Context, now time.Time) error {
	if s.crossChain == nil {
		return nil
	}
	rows, err := s.pool.Query(ctx, `SELECT id, invoice_id, option_id, origin_asset, deposit_address, status, shown_until,
		    deadline, coalesce(address_deadline, deadline), deposit_seen_at, converted_at,
		    coalesce(deposited_amount::text, ''), coalesce(delivered_amount::text, ''),
		    coalesce(refunded_amount::text, ''), coalesce(refund_reason, ''),
		    origin_txs, destination_txs, amount_out::text
		FROM crosschain_quotes WHERE next_check_at <= $1
		ORDER BY status = 'PENDING_DEPOSIT', next_check_at LIMIT $2`, now, trackBatch)
	if err != nil {
		return fmt.Errorf("read cross-chain quotes to check: %w", err)
	}
	quotes, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (trackedQuote, error) {
		var q trackedQuote
		var amountOut string
		var originRaw, destRaw []byte
		err := row.Scan(&q.id, &q.invoiceID, &q.optionID, &q.origin, &q.address, &q.status, &q.shownUntil, &q.deadline,
			&q.addressDeadline, &q.depositSeenAt, &q.convertedAt, &q.deposited, &q.delivered, &q.refundedText,
			&q.refundReason, &originRaw, &destRaw, &amountOut)
		if err != nil {
			return q, err
		}
		if q.refundedText != "" {
			q.refunded, _ = new(big.Int).SetString(q.refundedText, 10)
		} else {
			q.refunded = new(big.Int)
		}
		q.amountOut, _ = new(big.Int).SetString(amountOut, 10)
		_ = json.Unmarshal(originRaw, &q.originTxs)
		_ = json.Unmarshal(destRaw, &q.destinationTxs)
		return q, nil
	})
	if err != nil {
		return fmt.Errorf("read cross-chain quotes to check: %w", err)
	}
	errs := make([]error, len(quotes))
	delays := make([]trackDelay, len(quotes))
	readers := make(chan struct{}, trackReaders)
	var wg sync.WaitGroup
	for i, q := range quotes {
		readers <- struct{}{}
		wg.Go(func() {
			defer func() { <-readers }()
			delays[i], errs[i] = s.track(ctx, q, now)
		})
	}
	wg.Wait()

	var ids []string
	var nexts []*time.Time
	var guards []string
	for _, d := range delays {
		if !d.needed {
			continue
		}
		ids = append(ids, d.id)
		nexts = append(nexts, d.next)
		guards = append(guards, d.guardStatus)
	}
	if len(ids) > 0 {
		if _, err := s.pool.Exec(ctx, `UPDATE crosschain_quotes AS q
			SET next_check_at = v.next_at
			FROM unnest($1::uuid[], $2::timestamptz[], $3::text[]) AS v(id, next_at, guard_status)
			WHERE q.id = v.id AND (v.guard_status = '' OR q.status = v.guard_status)`,
			ids, nexts, guards); err != nil {
			errs = append(errs, fmt.Errorf("update unchanged cross-chain quotes: %w", err))
		}
	}
	return errors.Join(errs...)
}

func (s *Service) track(ctx context.Context, q trackedQuote, now time.Time) (trackDelay, error) {
	read, cancel := context.WithTimeout(ctx, trackTimeout)
	status, err := s.crossChain.Status(read, q.address)
	cancel()
	if err == nil {
		if quoteUnchanged(q, status) {
			return trackDelay{
				needed:      true,
				id:          q.id,
				next:        nextCheck(q, status.Status, q.convertedAt, now),
				guardStatus: q.status,
			}, nil
		}
		return trackDelay{}, s.keepStatus(ctx, q, status, now)
	}
	if errors.Is(err, intents.ErrUnknownStatus) {
		slog.Error("ALERT cross-chain status unknown: what happened to a deposit can't be told", "quote", q.id,
			"invoice", q.invoiceID, "err", err)
	} else {
		slog.Warn("read cross-chain status", "quote", q.id, "err", err)
	}
	// Only an answer ends tracking: a deposit made while 1Click can't be read would otherwise go unseen.
	var next *time.Time
	switch at := nextCheck(q, q.status, q.convertedAt, now); {
	case at != nil:
		retry := now.Add(trackRetry)
		if at.Before(retry) {
			at = &retry
		}
		next = at
	case q.status == intents.PendingDeposit && now.After(q.addressDeadline.Add(trackGiveUp)):
		slog.Error("ALERT cross-chain status unread a week past the address deadline; not reading it again",
			"quote", q.id, "invoice", q.invoiceID, "err", err)
	case !intents.Final(q.status):
		later := now.Add(trackAfter)
		next = &later
	}
	return trackDelay{needed: true, id: q.id, next: next}, nil
}

func quoteUnchanged(q trackedQuote, st intents.Status) bool {
	if st.Status != q.status {
		return false
	}
	if st.Status != intents.PendingDeposit && q.depositSeenAt == nil {
		return false
	}
	if st.Status == intents.Success && q.convertedAt == nil {
		return false
	}
	if st.Deposited != "" && st.Deposited != q.deposited {
		return false
	}
	if st.Delivered != "" && st.Delivered != q.delivered {
		return false
	}
	if st.Refunded != "" && st.Refunded != q.refundedText {
		return false
	}
	if st.RefundReason != "" && st.RefundReason != q.refundReason {
		return false
	}
	if len(st.OriginTxs) > 0 && !slices.Equal(st.OriginTxs, q.originTxs) {
		return false
	}
	if len(st.DestinationTxs) > 0 && !slices.Equal(st.DestinationTxs, q.destinationTxs) {
		return false
	}
	return true
}

func (s *Service) keepStatus(ctx context.Context, q trackedQuote, st intents.Status, now time.Time) error {
	converted := q.convertedAt
	if converted == nil && st.Status == intents.Success {
		converted = &now
	}
	next := nextCheck(q, st.Status, converted, now)
	origin, _ := json.Marshal(st.OriginTxs)
	destination, _ := json.Marshal(st.DestinationTxs)
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE crosschain_quotes SET status = $2, next_check_at = $3,
		    deposited_amount = coalesce($4::numeric, deposited_amount), delivered_amount = coalesce($5::numeric, delivered_amount),
		    refunded_amount = coalesce($6::numeric, refunded_amount), refund_reason = coalesce($7, refund_reason),
		    origin_txs = CASE WHEN $8::jsonb = '[]' THEN origin_txs ELSE $8 END,
		    destination_txs = CASE WHEN $9::jsonb = '[]' THEN destination_txs ELSE $9 END,
		    deposit_seen_at = coalesce(deposit_seen_at, CASE WHEN $2 <> 'PENDING_DEPOSIT' THEN $10::timestamptz END),
		    converted_at = coalesce(converted_at, $11)
		  WHERE id = $1 AND status = $12`, q.id, st.Status, next, orNil(st.Deposited), orNil(st.Delivered),
			orNil(st.Refunded), orNil(st.RefundReason), origin, destination, now, converted, q.status)
		if err != nil {
			return fmt.Errorf("keep cross-chain quote %s: %w", q.id, err)
		}
		if tag.RowsAffected() == 0 {
			return nil // the row moved on since it was read
		}
		return s.statusHistory(ctx, tx, q, st)
	})
}

func (s *Service) statusHistory(ctx context.Context, tx pgx.Tx, q trackedQuote, st intents.Status) error {
	add := func(kind string, data history.Data) error {
		return history.Add(ctx, tx, q.optionID, kind, history.System, data)
	}
	// History's txHash is a Base transaction, as every reader expects; the payer's chain's own is in crossChain.
	baseTx := func(txs []intents.Tx) string {
		if len(txs) == 0 || !baseTxHash.MatchString(strings.ToLower(txs[0].Hash)) {
			return ""
		}
		return strings.ToLower(txs[0].Hash)
	}
	// Each event once, also if 1Click's status ever moves back.
	if q.depositSeenAt == nil && intents.DepositSeen(st.Status) {
		if err := add(history.CrossChainDeposit, history.Data{Asset: q.origin, Amount: st.Deposited}); err != nil {
			return err
		}
		// The USDC is on its way to the Base option, so the pay link opens on it.
		if err := s.pickTracked(ctx, tx, q); err != nil {
			return err
		}
	}
	if q.convertedAt == nil && st.Status == intents.Success {
		// EXACT_OUTPUT delivers the quote's amount: another leaves the invoice short or overpaid.
		if delivered, ok := new(big.Int).SetString(st.Delivered, 10); ok && delivered.Cmp(q.amountOut) != 0 {
			slog.Error("ALERT cross-chain swap delivered another amount than its quote", "quote", q.id,
				"invoice", q.invoiceID, "delivered", st.Delivered, "quoted", q.amountOut.String())
		}
		if err := add(history.CrossChainConverted, history.Data{Amount: st.Delivered, TxHash: baseTx(st.DestinationTxs)}); err != nil {
			return err
		}
	}
	// A short deposit's refund ends the swap; a slippage or extra refund comes after conversion.
	refunded, ok := new(big.Int).SetString(st.Refunded, 10)
	if more := ok && refunded.Cmp(q.refunded) > 0; more || (q.status != intents.Refunded && st.Status == intents.Refunded) {
		data := history.Data{Asset: q.origin, Reason: st.RefundReason}
		if more {
			data.Amount = refunded.String()
		}
		if err := add(history.CrossChainRefunded, data); err != nil {
			return err
		}
	}
	if q.status != intents.Failed && st.Status == intents.Failed {
		slog.Error("ALERT cross-chain swap failed: 1Click returns the deposit or handles it by hand", "quote", q.id,
			"invoice", q.invoiceID)
		return add(history.CrossChainFailed, history.Data{Asset: q.origin})
	}
	return nil
}

// nextCheck is nil for never; a seen deposit is read until it ends, an unpaid quote until its address closes.
func nextCheck(q trackedQuote, status string, converted *time.Time, now time.Time) *time.Time {
	at := func(d time.Duration) *time.Time { t := now.Add(d); return &t }
	switch {
	case status == intents.Success && now.Before(converted.Add(trackAfter)):
		return at(trackLate)
	case intents.Final(status):
		return nil
	case status == intents.KnownDepositTx || status == intents.Processing:
		return at(trackConverting)
	case now.Before(q.shownUntil):
		return at(trackWaiting)
	case intents.DepositSeen(status):
		return at(trackLate)
	case now.Before(q.deadline.Add(trackAfter)):
		return at(trackIdle)
	case now.Before(q.addressDeadline):
		return at(trackCold)
	}
	return nil
}

var baseTxHash = regexp.MustCompile(`^0x[0-9a-f]{64}$`)

func (s *Service) pickTracked(ctx context.Context, tx pgx.Tx, q trackedQuote) error {
	tag, err := tx.Exec(ctx, `UPDATE invoices SET picked_id = $2 WHERE id = $1 AND picked_id IS DISTINCT FROM $2
		AND (SELECT count(*) FROM invoices o WHERE o.main_id = $1) > 0`, q.invoiceID, q.optionID)
	if err != nil {
		return fmt.Errorf("pick invoice %s Base option: %w", q.invoiceID, err)
	}
	if tag.RowsAffected() == 0 {
		return nil
	}
	return history.Add(ctx, tx, q.optionID, history.OptionPicked, history.System, history.Data{Option: q.optionID})
}

func orNil(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}
