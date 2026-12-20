package webhook

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

// ProblemSQL is a delivery that failed or waits on a turned-off endpoint; d and w are the SQL aliases.
func ProblemSQL(d, w string) string {
	return "(" + d + ".status = 'failed' OR NOT " + w + ".enabled AND " + d + ".status = 'pending')"
}

// PaymentDelivery is a payment's latest problem delivery.
type PaymentDelivery struct {
	EndpointID, EventID string
}

func ProblemDeliveries(ctx context.Context, db queryer, ids []string) (map[string]PaymentDelivery, error) {
	rows, err := db.Query(ctx, `SELECT DISTINCT ON (e.invoice_id) e.invoice_id,d.endpoint_id::text,d.event_id
  FROM webhook_events e JOIN webhook_deliveries d ON d.event_id = e.id JOIN webhook_endpoints endpoint ON endpoint.id = d.endpoint_id
  WHERE e.invoice_id = ANY($1::text[]) AND `+ProblemSQL("d", "endpoint")+`
  ORDER BY e.invoice_id,e.sequence DESC,d.endpoint_id`, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := make(map[string]PaymentDelivery)
	for rows.Next() {
		var id string
		var delivery PaymentDelivery
		if err := rows.Scan(&id, &delivery.EndpointID, &delivery.EventID); err != nil {
			return nil, err
		}
		result[id] = delivery
	}
	return result, rows.Err()
}

type EndpointProblem struct {
	ID, StoreID, Description string
	Enabled, Livemode        bool
	Failed, DisabledPending  int64
	LastProblemAt            time.Time
}

func ProblemEndpoints(ctx context.Context, db queryer, profileID, storeID string, live *bool, limit int) ([]EndpointProblem, error) {
	args := []any{profileID, limit + 1}
	where := "w.profile_id = $1"
	if storeID != "" {
		args = append(args, storeID)
		where += fmt.Sprintf(" AND (m.store_id = $%d::uuid OR e.invoice_id IS NULL AND w.store_id = $%d::uuid)", len(args), len(args))
	}
	if live != nil {
		args = append(args, *live)
		where += fmt.Sprintf(" AND w.livemode = $%d", len(args))
	}
	rows, err := db.Query(ctx, `SELECT w.id::text,coalesce(w.store_id::text,''),w.description,w.enabled,w.livemode,
   count(*) FILTER (WHERE d.status = 'failed'),count(*) FILTER (WHERE d.status = 'pending' AND NOT w.enabled),max(d.updated_at)
   FROM webhook_endpoints w
   CROSS JOIN LATERAL (
     SELECT d.event_id,'failed'::text AS status,d.updated_at FROM webhook_deliveries d
       WHERE d.endpoint_id = w.id AND d.status = 'failed'
     UNION ALL
     SELECT d.event_id,'pending'::text AS status,d.updated_at FROM webhook_deliveries d
       WHERE NOT w.enabled AND d.endpoint_id = w.id AND d.status = 'pending'
   ) d
   JOIN webhook_events e ON e.id = d.event_id
   LEFT JOIN invoices m ON m.id = e.invoice_id WHERE `+where+`
   GROUP BY w.id ORDER BY max(d.updated_at) DESC,w.id LIMIT $2`, args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[EndpointProblem])
}
