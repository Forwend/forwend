package invoice

import (
	"context"
	"encoding/hex"
	"fmt"
	"math/big"
	"regexp"
	"strings"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/address"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/forwend/forwend/apps/backend/internal/finality"
	"github.com/forwend/forwend/apps/backend/internal/ledger"
	"github.com/jackc/pgx/v5"
)

// Get takes the pay link's secret token, never an on-chain id: the chain makes those public.
func (s *Service) Get(ctx context.Context, payToken string) (Invoice, error) {
	id, ok := idOf(payToken)
	if !ok {
		return Invoice{}, ErrNotFound
	}
	return s.get(ctx, "", id, false)
}

func idOf(payToken string) (string, bool) {
	var token [32]byte
	if !payTokenShape.MatchString(payToken) {
		return "", false
	}
	_, _ = hex.Decode(token[:], []byte(payToken))
	return hexID(address.InvoiceID(token)), true
}

var payTokenShape = regexp.MustCompile(`^[0-9a-f]{64}$`)

func PayURL(webURL, payToken string) string { return webURL + "/pay/" + payToken }

func (s *Service) GetOfProfile(ctx context.Context, profileID, id string) (Invoice, error) {
	return s.get(ctx, profileID, id, false)
}

// GetManyOfProfile reads several invoices of one profile in batched queries, keyed by main invoice ID.
func (s *Service) GetManyOfProfile(ctx context.Context, profileID string, ids []string) (map[string]Invoice, error) {
	if profileID == "" || len(ids) == 0 {
		return map[string]Invoice{}, nil
	}
	return s.getMany(ctx, profileID, ids, false)
}

func (s *Service) GetProfileSummary(ctx context.Context, profileID, id string) (Invoice, error) {
	return s.get(ctx, profileID, id, true)
}

func (s *Service) Unnumbered(ctx context.Context, id string) (bool, error) {
	var unnumbered bool
	if err := s.pool.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM invoices WHERE id = lower($1) AND number IS NULL)",
		id).Scan(&unnumbered); err != nil {
		return false, fmt.Errorf("read invoice %s number: %w", id, err)
	}
	return unnumbered, nil
}

// get reads any profile's invoice when profileID is "".
func (s *Service) get(ctx context.Context, profileID, id string, summary bool) (Invoice, error) {
	found, err := s.getMany(ctx, profileID, []string{id}, summary)
	if err != nil {
		return Invoice{}, err
	}
	for _, inv := range found {
		return inv, nil
	}
	return Invoice{}, ErrNotFound
}

type intentRow struct {
	status string
	wait   *string
	next   time.Time
	signed *time.Time
}

func (s *Service) getMany(ctx context.Context, profileID string, rawIDs []string, summary bool) (map[string]Invoice, error) {
	seen := make(map[string]struct{}, len(rawIDs))
	clean := make([]string, 0, len(rawIDs))
	for _, raw := range rawIDs {
		id := strings.ToLower(raw)
		if len(id) != 66 || !strings.HasPrefix(id, "0x") || strings.Trim(id[2:], "0123456789abcdef") != "" {
			continue
		}
		if _, dup := seen[id]; dup {
			continue
		}
		seen[id] = struct{}{}
		clean = append(clean, id)
	}
	if len(clean) == 0 {
		return map[string]Invoice{}, nil
	}

	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var baseRows pgx.Rows
	if profileID != "" {
		baseRows, err = tx.Query(ctx, "SELECT "+invoiceColumns+" FROM "+invoicesWithMeta+
			` WHERE invoices.id IN (SELECT coalesce(main_id, id) FROM invoices WHERE id = ANY($1::text[]) AND profile_id = $2)
			  AND invoices.profile_id = $2`, clean, profileID)
	} else {
		baseRows, err = tx.Query(ctx, "SELECT "+invoiceColumns+" FROM "+invoicesWithMeta+
			` WHERE invoices.id IN (SELECT coalesce(main_id, id) FROM invoices WHERE id = ANY($1::text[]))`, clean)
	}
	if err != nil {
		return nil, fmt.Errorf("read invoices: %w", err)
	}
	items, err := pgx.CollectRows(baseRows, func(row pgx.CollectableRow) (Invoice, error) { return scanInvoice(row) })
	if err != nil {
		return nil, err
	}
	if len(items) == 0 {
		return map[string]Invoice{}, tx.Commit(ctx)
	}

	byID := make(map[string]*Invoice, len(items))
	mainIDs := make([]string, len(items))
	for i := range items {
		mainIDs[i] = items[i].ID
		byID[items[i].ID] = &items[i]
	}

	intents := make(map[string]*intentRow, len(items))
	scalarRows, err := tx.Query(ctx, `SELECT m.id, NOT p.crosschain_off, `+PaidAtSQL("o.id")+`,
		coalesce(
		    (SELECT to_timestamp(block_time) FROM receiver_outflows WHERE invoice_id = o.id AND kind = 'settlement'
		        AND ledger_transaction_id IS NOT NULL),
		    (SELECT created_at FROM ledger_transactions WHERE invoice_id = o.id AND kind = 'settlement')),
		(SELECT max(checked_at) + make_interval(secs => $2) FROM invoice_rechecks
		    WHERE invoice_id = m.id AND checked_at > now() - make_interval(secs => $2)),
		next_rev.id, next_rev.number, coalesce(next_rev.pay_token, ''),
		coalesce(m.memo, ''),
		prev_rev.id, prev_rev.number,
		iv.views, iv.first_at, iv.last_at,
		ir.enabled, ir.stopped_at,
		si.status, si.wait, si.next_attempt_at, si.signed_at
		FROM invoices m
		JOIN invoices o ON o.id = coalesce(m.chosen_id, m.id) AND o.profile_id = m.profile_id
		JOIN profiles p ON p.id = m.profile_id
		LEFT JOIN invoices next_rev ON next_rev.id = m.replaced_by
		LEFT JOIN invoices prev_rev ON prev_rev.replaced_by = m.id
		LEFT JOIN invoice_views iv ON iv.invoice_id = m.id
		LEFT JOIN invoice_reminders ir ON ir.invoice_id = m.id
		LEFT JOIN settlement_intents si ON si.invoice_id = o.id
		WHERE m.id = ANY($1::text[])`, mainIDs, RecheckEvery.Seconds())
	if err != nil {
		return nil, fmt.Errorf("read invoice details: %w", err)
	}
	for scalarRows.Next() {
		var id, nextPay, memo string
		var crossChainOn bool
		var paidAt *int64
		var settledAt, nextCheck *time.Time
		var nextID, prevID *string
		var nextNum, prevNum *int64
		var viewsCount *int64
		var viewsFirst, viewsLast *time.Time
		var remOn *bool
		var remStopped *time.Time
		var siStatus, siWait *string
		var siNext, siSigned *time.Time
		if err := scalarRows.Scan(&id, &crossChainOn, &paidAt, &settledAt, &nextCheck,
			&nextID, &nextNum, &nextPay, &memo, &prevID, &prevNum,
			&viewsCount, &viewsFirst, &viewsLast, &remOn, &remStopped,
			&siStatus, &siWait, &siNext, &siSigned); err != nil {
			scalarRows.Close()
			return nil, fmt.Errorf("read invoice details: %w", err)
		}
		inv := byID[id]
		inv.CrossChainOn = crossChainOn && !s.crossChainOff
		if inv.PaymentStatus == ledger.Paid && paidAt != nil {
			inv.PaidAt = time.Unix(*paidAt, 0).UTC()
		}
		if settledAt != nil {
			inv.SettledAt = settledAt.UTC()
		}
		if nextCheck != nil {
			inv.NextCheckAt = nextCheck.UTC()
		}
		if nextID != nil && nextNum != nil {
			inv.ReplacedBy = &Revision{ID: *nextID, Number: *nextNum, PayToken: nextPay}
		}
		if profileID != "" {
			inv.Memo = memo
			if prevID != nil && prevNum != nil {
				inv.Replaces = &Revision{ID: *prevID, Number: *prevNum}
			}
			if viewsCount != nil {
				inv.Views = Views{Count: *viewsCount, FirstAt: viewsFirst.UTC(), LastAt: viewsLast.UTC()}
			}
			if remOn != nil {
				inv.Reminders.On = *remOn
			}
			if remStopped != nil {
				inv.Reminders.StoppedAt = remStopped.UTC()
			}
			if siStatus != nil && siNext != nil {
				intents[id] = &intentRow{status: *siStatus, wait: siWait, next: *siNext, signed: siSigned}
			}
		}
	}
	scalarRows.Close()
	if err := scalarRows.Err(); err != nil {
		return nil, fmt.Errorf("read invoice details: %w", err)
	}

	options, err := readPaymentOptionsFor(ctx, tx, mainIDs, summary)
	if err != nil {
		return nil, err
	}
	lines, err := readLinesFor(ctx, tx, mainIDs)
	if err != nil {
		return nil, err
	}
	crossChain, err := readCrossChainFor(ctx, tx, mainIDs, false)
	if err != nil {
		return nil, err
	}

	var optionIDs []string
	chainSeen := map[uint64]struct{}{}
	var chainIDs []int64
	addChain := func(chainID uint64) {
		if _, ok := chainSeen[chainID]; !ok {
			chainSeen[chainID] = struct{}{}
			chainIDs = append(chainIDs, int64(chainID))
		}
	}
	for i := range items {
		inv := &items[i]
		inv.Options = options[inv.ID]
		inv.Lines = lines[inv.ID]
		inv.CrossChain = crossChain[inv.ID]
		addChain(inv.ChainID)
		for _, option := range inv.Options {
			optionIDs = append(optionIDs, option.ID)
			addChain(option.ChainID)
		}
	}

	amounts, err := ledger.ReadAmountsFor(ctx, tx, optionIDs)
	if err != nil {
		return nil, err
	}
	summaries, err := readDepositSummaries(ctx, tx, optionIDs)
	if err != nil {
		return nil, err
	}
	heads, err := readHeads(ctx, tx, chainIDs)
	if err != nil {
		return nil, err
	}

	var normalDepositIDs []string
	for _, optID := range optionIDs {
		if sum := summaries[optID]; sum != nil && sum.Count <= DepositPreviewLimit {
			normalDepositIDs = append(normalDepositIDs, optID)
		}
	}
	depositsByOption, err := readDepositsFor(ctx, tx, normalDepositIDs, heads)
	if err != nil {
		return nil, err
	}
	for i := range items {
		inv := &items[i]
		for j, option := range inv.Options {
			inv.Options[j].DepositSummary = summaries[option.ID]
			if sum := summaries[option.ID]; sum != nil {
				if sum.Count <= DepositPreviewLimit {
					inv.Options[j].Deposits = depositsByOption[option.ID]
				} else if inv.Options[j].Deposits, err = readDepositPreview(ctx, tx, option.ID, heads[option.ChainID], sum.Count); err != nil {
					return nil, err
				}
			}
			inv.Options[j].Amounts = amounts[option.ID]
			if option.ID == inv.OptionID {
				inv.Amounts = inv.Options[j].Amounts
				inv.Deposits = inv.Options[j].Deposits
				inv.DepositSummary = inv.Options[j].DepositSummary
			}
		}
	}

	if profileID == "" {
		updates, err := readUpdatesFor(ctx, tx, mainIDs)
		if err != nil {
			return nil, err
		}
		for i := range items {
			items[i].Updates = updates[items[i].ID]
		}
	} else { // the owner's read only; the public one leaves it out
		receipts, err := readPaymentReceipts(ctx, tx, mainIDs)
		if err != nil {
			return nil, err
		}
		sends, reminderEmails, err := readEmailsFor(ctx, tx, mainIDs)
		if err != nil {
			return nil, err
		}
		histories, err := readHistoryFor(ctx, tx, mainIDs)
		if err != nil {
			return nil, err
		}
		retainers, err := s.retainersFor(ctx, tx, mainIDs)
		if err != nil {
			return nil, err
		}
		now := s.currentTime()
		for i := range items {
			inv := &items[i]
			inv.Receipts = receipts[inv.ID]
			inv.SettlementWait = settlementWaitFrom(*inv, intents[inv.ID], heads[inv.ChainID])
			inv.Sends = sends[inv.ID]
			inv.Reminders.Emails = reminderEmails[inv.ID]
			inv.History = histories[inv.ID]
			inv.Updates = updatesFromHistory(inv.History)
			inv.Retainer = retainers[inv.ID]

			until := reopenClose(inv.SettleDeadline, inv.receiverDeployedAt)
			if inv.PaymentStatus == ledger.ExpiredPartiallyPaid && inv.RefundStatus == "held" &&
				inv.ClosesAt.Equal(inv.ExpiresAt) && now.Before(until) {
				var returned bool
				if err := tx.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM receiver_outflows WHERE invoice_id = $1 AND kind IN ('refund','settlement'))", inv.OptionID).Scan(&returned); err != nil {
					return nil, err
				}
				ready, err := ledger.ReopenReady(ctx, tx, inv.OptionID)
				if err != nil {
					return nil, err
				}
				capacity := !returned && ready
				if inv.LinkID != "" && capacity {
					if err := tx.QueryRow(ctx, linkCapacitySQL, inv.LinkID).Scan(&capacity); err != nil {
						return nil, fmt.Errorf("read payment link capacity: %w", err)
					}
				}
				if capacity {
					inv.ReopenUntil = until
				}
			}
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	result := make(map[string]Invoice, len(items))
	for _, inv := range items {
		result[inv.ID] = inv
	}
	return result, nil
}

// PaidAtSQL is the unix block time of the last deposit booked to the owner on option; read it once paid.
func PaidAtSQL(option string) string {
	return `(SELECT max(ct.block_time) FROM chain_transfers ct
		JOIN ledger_transactions l ON l.chain_transfer_id = ct.id
		JOIN ledger_entries e ON e.transaction_id = l.id AND e.account = 'recipient_payable'
		WHERE ct.invoice_id = ` + option + `)`
}

func settlementWaitFrom(inv Invoice, row *intentRow, head finality.Block) *SettlementWait {
	if inv.PaymentStatus != ledger.Paid || inv.SettlementStatus == "settled" {
		return nil
	}
	if row == nil {
		// Not expected: the ledger inserts the intent in the transaction that marks the invoice paid.
		return &SettlementWait{Kind: WaitSigning}
	}
	switch {
	case row.status == "refused":
		return &SettlementWait{Kind: WaitRefused}
	// A wait whose time has passed is over (a resolved stall can keep its kind), so it reads as the status alone.
	case row.wait != nil && *row.wait == "cap" && row.next.After(time.Now()):
		return &SettlementWait{Kind: WaitDailyLimit, Until: row.next.UTC()}
	case row.wait != nil && row.next.After(time.Now()): // retry, or a sent settle the signer can't resolve yet
		return &SettlementWait{Kind: WaitRetrying, Until: row.next.UTC()}
	case row.status == "sent" && row.signed != nil:
		// The settle mines moments after signing, so signed_at stands in for its block time.
		w := &SettlementWait{Kind: WaitFinalizing}
		if t := row.signed.Unix(); t > int64(head.Time) {
			w.TimeLeft = time.Duration(t-int64(head.Time)) * time.Second
		}
		return w
	default:
		return &SettlementWait{Kind: WaitSigning}
	}
}

// readHead is the head progress counts to: on an arbitrum_batch chain, where it is expected by the last scanned block.
func readHead(ctx context.Context, db paymentReader, chainID uint64) (finality.Block, error) {
	heads, err := readHeads(ctx, db, []int64{int64(chainID)})
	if err != nil {
		return finality.Block{}, err
	}
	return heads[chainID], nil
}

func readHeads(ctx context.Context, db paymentReader, chainIDs []int64) (map[uint64]finality.Block, error) {
	if len(chainIDs) == 0 {
		return map[uint64]finality.Block{}, nil
	}
	rows, err := db.Query(ctx, `SELECT c.chain_id, c.last_finalized_block, c.last_finalized_time, c.last_scanned_time,
		ch.confirm_tag = $2
		FROM chain_cursors c JOIN chains ch ON ch.chain_id = c.chain_id WHERE c.chain_id = ANY($1::bigint[])`,
		chainIDs, chain.ArbitrumBatch)
	if err != nil {
		return nil, fmt.Errorf("read chain cursors: %w", err)
	}
	defer rows.Close()
	out := make(map[uint64]finality.Block, len(chainIDs))
	for rows.Next() {
		var id uint64
		var head finality.Block
		var scanned uint64
		var batch bool
		if err := rows.Scan(&id, &head.Number, &head.Time, &scanned, &batch); err != nil {
			return nil, fmt.Errorf("read chain cursors: %w", err)
		}
		if batch {
			head = finality.BatchHead(head, scanned)
		}
		out[id] = head
	}
	return out, rows.Err()
}

func readPaymentOptionsFor(ctx context.Context, db paymentReader, ids []string, activeOnly bool) (map[string][]Option, error) {
	rows, err := db.Query(ctx, `SELECT coalesce(i.main_id,i.id),i.id,i.chain_id,i.token_contract,t.symbol,t.decimals,c.name,
        i.amount::text,i.network_fee::text,i.platform_fee::text,i.fees_paid_by,i.receive_address,i.closes_at FROM invoices i
        JOIN tokens t ON t.chain_id = i.chain_id AND t.contract = i.token_contract JOIN chains c ON c.chain_id = i.chain_id
        WHERE (i.id = ANY($1::text[]) OR i.main_id = ANY($1::text[])) AND (NOT $2
        OR i.main_id IS NULL
        OR i.id = (SELECT coalesce(m.chosen_id,m.id) FROM invoices m WHERE m.id=coalesce(i.main_id,i.id))
        OR EXISTS (SELECT 1 FROM chain_transfers d WHERE d.invoice_id=i.id AND d.status <> 'reorged')
        OR EXISTS (SELECT 1 FROM receiver_outflows o WHERE o.invoice_id=i.id)
        OR EXISTS (SELECT 1 FROM invoice_balance_alerts a WHERE a.invoice_id=i.id))
        ORDER BY coalesce(i.main_id,i.id),i.chain_id,t.symbol,i.token_contract`, ids, activeOnly)
	if err != nil {
		return nil, fmt.Errorf("read payment options: %w", err)
	}
	defer rows.Close()
	result := make(map[string][]Option, len(ids))
	for rows.Next() {
		var main, amount, networkFee, platformFee, feesPaidBy string
		var closes int64
		var option Option
		if err := rows.Scan(&main, &option.ID, &option.ChainID, &option.Token, &option.Symbol, &option.Decimals, &option.Network,
			&amount, &networkFee, &platformFee, &feesPaidBy, &option.ReceiveAddress, &closes); err != nil {
			return nil, err
		}
		option.Amount, _ = new(big.Int).SetString(amount, 10)
		option.Fees = scanFees(networkFee, platformFee, feesPaidBy)
		option.ClosesAt = time.Unix(closes, 0).UTC()
		result[main] = append(result[main], option)
	}
	return result, rows.Err()
}

func readLines(ctx context.Context, q paymentReader, id string) ([]Line, error) {
	lines, err := readLinesFor(ctx, q, []string{id})
	if err != nil {
		return nil, err
	}
	return lines[id], nil
}

func readLinesFor(ctx context.Context, q paymentReader, ids []string) (map[string][]Line, error) {
	rows, err := q.Query(ctx, `SELECT invoice_id, description, quantity::text, unit_price::text, amount::text
		FROM invoice_lines WHERE invoice_id = ANY($1::text[]) ORDER BY invoice_id, position`, ids)
	if err != nil {
		return nil, fmt.Errorf("read invoice lines: %w", err)
	}
	defer rows.Close()
	out := make(map[string][]Line, len(ids))
	for rows.Next() {
		var id, unitPrice, amount string
		var l Line
		if err := rows.Scan(&id, &l.Description, &l.Quantity, &unitPrice, &amount); err != nil {
			return nil, fmt.Errorf("read invoice lines: %w", err)
		}
		l.UnitPrice, _ = new(big.Int).SetString(unitPrice, 10)
		l.Amount, _ = new(big.Int).SetString(amount, 10)
		out[id] = append(out[id], l)
	}
	return out, rows.Err()
}
