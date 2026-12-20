package invoice

import (
	"context"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/ledger"
	"github.com/forwend/forwend/apps/backend/internal/webhook"
	"github.com/jackc/pgx/v5"
)

type PaymentAttention struct {
	Invoice  Invoice
	Problems []PaymentProblem
}

type PaymentAttentionPage struct {
	Webhooks          []webhook.EndpointProblem
	WebhooksTruncated bool
	SnapshotAt        time.Time
	Items             []PaymentAttention
	NextCursor        string
}

// attentionIDsCTE gathers every main invoice ID needing owner attention from small partial indexes instead of
// scanning all of the profile's invoices.
func attentionIDsCTE(profile, delay string) string {
	return `attention_ids AS MATERIALIZED (
 SELECT coalesce(i.main_id, i.id) AS main_id
 FROM invoices i
 WHERE i.profile_id = ` + profile + ` AND i.payment_status = 'partially_paid'
   AND ` + ledger.OwedSQL("i.id") + ` < i.amount
 UNION
 SELECT coalesce(i.main_id, i.id)
 FROM invoices i
 WHERE i.profile_id = ` + profile + ` AND i.refund_status IN ('held', 'refund_pending')
 UNION
 SELECT coalesce(i.main_id, i.id)
 FROM chain_transfers d JOIN invoices i ON i.id = d.invoice_id
 WHERE d.profile_id = ` + profile + ` AND NOT d.booked AND d.status <> 'reorged' AND d.status = 'confirmed'
 UNION
 SELECT coalesce(i.main_id, i.id)
 FROM receiver_outflows o JOIN invoices i ON i.id = o.invoice_id
 WHERE o.kind <> 'recovery' AND o.ledger_transaction_id IS NULL AND i.profile_id = ` + profile + `
 UNION
 SELECT coalesce(i.main_id, i.id)
 FROM receiver_outflows o JOIN invoices i ON i.id = o.invoice_id
 WHERE o.policy_exception IS NOT NULL AND i.profile_id = ` + profile + `
 UNION
 SELECT coalesce(i.main_id, i.id)
 FROM invoice_balance_alerts a JOIN invoices i ON i.id = a.invoice_id
 WHERE i.profile_id = ` + profile + `
 UNION
 SELECT coalesce(i.main_id, i.id)
 FROM invoice_balances b JOIN invoices i ON i.id = b.invoice_id
 WHERE (b.receiver < 0 OR b.recipient_payable > 0 OR b.payer_held > 0) AND i.profile_id = ` + profile + `
   AND (EXISTS (SELECT 1 FROM chain_transfers d WHERE d.invoice_id = i.id AND d.status <> 'reorged')
     OR EXISTS (SELECT 1 FROM receiver_outflows o WHERE o.invoice_id = i.id)
     OR EXISTS (SELECT 1 FROM invoice_balance_alerts a WHERE a.invoice_id = i.id))
 UNION
 SELECT coalesce(i.main_id, i.id)
 FROM settlement_intents intent JOIN invoices i ON i.id = intent.invoice_id
 WHERE intent.status <> 'confirmed' AND i.profile_id = ` + profile + `
   AND (intent.status = 'refused' OR intent.wait IS NOT NULL
        OR intent.created_at <= transaction_timestamp() - make_interval(secs => ` + delay + `))
 UNION
 SELECT e.invoice_id
 FROM webhook_endpoints w
 JOIN webhook_deliveries d ON d.endpoint_id = w.id
 JOIN webhook_events e ON e.id = d.event_id
 WHERE w.profile_id = ` + profile + ` AND d.status = 'failed' AND e.invoice_id IS NOT NULL
 UNION
 SELECT e.invoice_id
 FROM webhook_endpoints w
 JOIN webhook_deliveries d ON d.endpoint_id = w.id
 JOIN webhook_events e ON e.id = d.event_id
 WHERE w.profile_id = ` + profile + ` AND NOT w.enabled AND d.status = 'pending' AND e.invoice_id IS NOT NULL
)`
}

func (s *Service) PaymentAttention(ctx context.Context, profileID string, q PaymentQuery) (PaymentAttentionPage, error) {
	q.Attention = true
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return PaymentAttentionPage{}, err
	}
	defer tx.Rollback(ctx)
	page, err := readPaymentPage(ctx, tx, profileID, q)
	if err != nil {
		return PaymentAttentionPage{}, err
	}
	result := PaymentAttentionPage{Items: make([]PaymentAttention, 0, len(page.Items)), NextCursor: page.NextCursor}
	if err := tx.QueryRow(ctx, "SELECT transaction_timestamp()").Scan(&result.SnapshotAt); err != nil {
		return PaymentAttentionPage{}, err
	}
	options, err := readOperationOptions(ctx, tx, page.Items, true)
	if err != nil {
		return PaymentAttentionPage{}, err
	}
	ids := make([]string, len(page.Items))
	for i := range page.Items {
		ids[i] = page.Items[i].ID
	}
	deliveries, err := webhook.ProblemDeliveries(ctx, tx, ids)
	if err != nil {
		return PaymentAttentionPage{}, err
	}
	for _, inv := range page.Items {
		item := PaymentAttention{Invoice: inv}
		for _, option := range options[inv.ID] {
			item.Problems = append(item.Problems, optionProblems(inv, option, result.SnapshotAt)...)
		}
		if delivery, ok := deliveries[inv.ID]; ok {
			item.Problems = append(item.Problems, PaymentProblem{Code: ProblemWebhookDelivery, Action: ActionReviewWebhooks, EndpointID: delivery.EndpointID, EventID: delivery.EventID})
		}
		result.Items = append(result.Items, item)
	}
	if q.IncludeWebhookOperations {
		endpoints, err := webhook.ProblemEndpoints(ctx, tx, profileID, q.StoreID, q.Livemode, q.Limit)
		if err != nil {
			return PaymentAttentionPage{}, err
		}
		result.WebhooksTruncated = len(endpoints) > q.Limit
		if result.WebhooksTruncated {
			endpoints = endpoints[:q.Limit]
		}
		result.Webhooks = endpoints
	}
	return result, tx.Commit(ctx)
}
