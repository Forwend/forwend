package paymentapi

import (
	"net/http"

	"github.com/forwend/forwend/apps/backend/internal/auth"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/mid"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
)

func attention(invoices *invoice.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		query, err := readQuery(r)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		query.IncludeWebhookOperations = mid.ProfileAccess(r).Can(auth.Webhooks)
		page, err := invoices.PaymentAttention(r.Context(), r.PathValue("profileId"), query)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		out := struct {
			Items             []attentionItemJSON  `json:"items"`
			NextCursor        *string              `json:"nextCursor"`
			Webhooks          []webhookProblemJSON `json:"webhooks"`
			WebhooksTruncated bool                 `json:"webhooksTruncated"`
		}{Items: []attentionItemJSON{}, NextCursor: httpio.OrNull(page.NextCursor), Webhooks: []webhookProblemJSON{},
			WebhooksTruncated: page.WebhooksTruncated}
		for _, item := range page.Items {
			row := attentionItemJSON{rowJSON: toRow(item.Invoice), Problems: []problemJSON{}}
			for _, problem := range item.Problems {
				row.Problems = append(row.Problems, toProblem(problem))
			}
			out.Items = append(out.Items, row)
		}
		for _, endpoint := range page.Webhooks {
			out.Webhooks = append(out.Webhooks, webhookProblemJSON{EndpointID: endpoint.ID, Description: endpoint.Description,
				Failed: endpoint.Failed, DisabledPending: endpoint.DisabledPending})
		}
		httpio.WriteJSON(w, http.StatusOK, out)
	}
}
