package invoiceapi

import (
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/mid"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/paymentio"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
	"github.com/forwend/forwend/apps/backend/internal/webhook"
)

func createInvoice(invoices *invoice.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		key, err := httpio.IdempotencyKey(r)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		var body createInvoiceBody
		if err := httpio.DecodeJSON(w, r, &body); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		var agreed *invoice.AgreedRequest
		if a := body.AgreedValue; a != nil {
			agreed = &invoice.AgreedRequest{Currency: a.Currency, Amount: a.Amount, Date: a.Date}
		}
		var repeat *invoice.Repeat
		if body.Repeat != nil {
			repeat = &invoice.Repeat{EndDate: body.Repeat.EndDate}
		}
		// A Developer or Finance member invoices for their own stores, the first one by default.
		if access := mid.ProfileAccess(r); access.Stores != nil {
			if body.StoreID == "" && len(access.Stores) > 0 {
				body.StoreID = access.Stores[0]
			}
			if !access.InStores(strings.ToLower(body.StoreID)) {
				httpio.WriteError(w, r, fmt.Errorf("%w: storeId must be one of the stores you work with", invoice.ErrInvalid))
				return
			}
		}
		metadata, err := paymentio.Metadata(body.Metadata)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		inv, created, err := invoices.Create(r.Context(), r.PathValue("profileId"), key, invoice.Request{
			Lines:     paymentio.Lines(body.Lines),
			Agreed:    agreed,
			Reminders: body.Reminders,
			Repeat:    repeat,
			ChainID:   body.ChainID, Token: body.Token, Amount: body.Amount, AmountUSD: body.AmountUSD,
			ExpiresInSeconds: body.ExpiresIn,
			Details: invoice.Details{Title: body.Title, Note: body.Note, DueDate: body.DueDate, SupplyDate: body.SupplyDate,
				ClientName: body.Client.Name, ClientEmail: body.Client.Email, ClientAddress: body.Client.Address,
				ClientCountry: body.Client.Country, ClientTaxID: body.Client.TaxID,
				SenderName: body.SenderName, ReturnURL: body.ReturnURL, Reference: body.Reference, Metadata: metadata},
			Replaces:   body.Replaces,
			FeesPaidBy: body.FeesPaidBy,
			StoreID:    body.StoreID,
			Caller:     invoice.Caller{Stores: mid.ProfileAccess(r).Stores, Livemode: mid.ProfileAccess(r).Livemode},
		})
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		status := http.StatusOK
		if created {
			status = http.StatusCreated
		}
		httpio.WriteJSON(w, status, toOwnerInvoiceJSON(inv))
	}
}

func listInvoices(invoices *invoice.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		limit, err := httpio.IntQuery(r, "limit", invoice.DefaultLimit)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		q, err := httpio.SearchQuery(r)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		query := r.URL.Query()
		access := mid.ProfileAccess(r)
		page, err := invoices.List(r.Context(), r.PathValue("profileId"), query.Get("cursor"), limit, query.Get("status"), query.Get("state"), q,
			access.Stores, access.Livemode)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		out := invoicesJSON{Items: []invoiceRowJSON{}}
		if page.NextCursor != "" {
			out.NextCursor = &page.NextCursor
		}
		for _, inv := range page.Items {
			out.Items = append(out.Items, toInvoiceRowJSON(inv))
		}
		httpio.WriteJSON(w, http.StatusOK, out)
	}
}

// Public: the pay link is the only key, so it leaves out the client's contact details.
func getInvoice(invoices *invoice.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		inv, err := invoices.Get(r.Context(), r.PathValue("payToken"))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		httpio.WriteJSON(w, http.StatusOK, paymentio.PublicInvoiceOf(inv))
	}
}

func cancelInvoice(invoices *invoice.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		inv, err := invoices.Cancel(r.Context(), r.PathValue("profileId"), r.PathValue("invoiceId"))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		httpio.WriteJSON(w, http.StatusOK, toOwnerInvoiceJSON(inv))
	}
}

func sendInvoice(invoices *invoice.Service, emails *mid.Buckets) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		key, err := httpio.IdempotencyKey(r)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		allow := func() time.Duration { return emails.Wait(mid.Everyone(r)) }
		inv, queued, err := invoices.Send(r.Context(), r.PathValue("profileId"), r.PathValue("invoiceId"), key, allow)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		status := http.StatusOK
		if queued {
			status = http.StatusCreated
		}
		httpio.WriteJSON(w, status, toOwnerInvoiceJSON(inv))
	}
}

func putReminders(invoices *invoice.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			On *bool `json:"on"`
		}
		if err := httpio.DecodeJSON(w, r, &body); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		if body.On == nil {
			httpio.WriteError(w, r, fmt.Errorf("%w: on must be true or false", invoice.ErrInvalid))
			return
		}
		if err := invoices.SetReminders(r.Context(), r.PathValue("profileId"), r.PathValue("invoiceId"),
			*body.On); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

func stopRepeat(invoices *invoice.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := invoices.StopRetainer(r.Context(), r.PathValue("profileId"), r.PathValue("invoiceId")); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

// It reads no body, so the mail provider's "List-Unsubscribe=One-Click" POST works too.
func stopReminders(invoices *invoice.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		number, from, err := invoices.StopReminders(r.Context(), r.PathValue("token"))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		httpio.WriteJSON(w, http.StatusOK, stoppedJSON{Number: number, From: httpio.OrNull(from)})
	}
}

// numbered keeps a link invoice from its owner's routes until its first deposit gives it a number.
func numbered(invoices *invoice.Service, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		unnumbered, err := invoices.Unnumbered(r.Context(), r.PathValue("invoiceId"))
		if err == nil && unnumbered {
			err = invoice.ErrNotFound
		}
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func getProfileInvoice(invoices *invoice.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		read := invoices.GetOfProfile
		if r.URL.Query().Get("view") == "summary" {
			read = invoices.GetProfileSummary
		}
		inv, err := read(r.Context(), r.PathValue("profileId"), r.PathValue("invoiceId"))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		httpio.WriteJSON(w, http.StatusOK, toOwnerInvoiceJSON(inv))
	}
}

func listOwed(invoices *invoice.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		limit, err := httpio.IntQuery(r, "limit", invoice.DefaultOwedLimit)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		access := mid.ProfileAccess(r)
		page, err := invoices.Owed(r.Context(), r.PathValue("profileId"), access.Stores, access.Livemode, limit)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		out := owedListJSON{Items: []owedJSON{}, Count: page.Count, Totals: []owedTotalJSON{}}
		for _, o := range page.Items {
			out.Items = append(out.Items, owedJSON{Kind: o.Kind, InvoiceID: o.InvoiceID, Number: o.Number,
				Reference: httpio.OrNull(o.Reference),
				Title:     httpio.OrNull(o.Title), ClientName: httpio.OrNull(o.ClientName), DueDate: httpio.OrNull(o.DueDate),
				DaysLate: o.DaysLate, OptionCount: o.OptionCount, ChainID: o.ChainID, Token: o.Token, Symbol: o.Symbol,
				Decimals: o.Decimals, Amount: o.Amount.String()})
		}
		for _, t := range page.Totals {
			out.Totals = append(out.Totals, owedTotalJSON{Decimals: t.Decimals, Amount: t.Amount.String()})
		}
		httpio.WriteJSON(w, http.StatusOK, out)
	}
}

func listEvents(invoices *invoice.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		limit := invoice.MaxEvents
		if v := r.URL.Query().Get("limit"); v != "" {
			n, err := strconv.Atoi(v)
			if err != nil {
				httpio.WriteError(w, r, fmt.Errorf("%w: limit must be a number", invoice.ErrInvalid))
				return
			}
			limit = n
		}
		access := mid.ProfileAccess(r)
		events, err := invoices.Events(r.Context(), r.PathValue("profileId"), limit, access.Stores, access.Livemode)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		out := eventsJSON{Items: []eventJSON{}}
		for _, e := range events {
			out.Items = append(out.Items, eventJSON{Title: httpio.OrNull(e.Title), ID: e.ID, Kind: e.Kind, InvoiceID: e.InvoiceID, Number: e.Number,
				ChainID: e.ChainID, Symbol: e.Symbol, Decimals: e.Decimals, Amount: e.Amount.String(),
				At: e.At.UTC().Format(time.RFC3339Nano)})
		}
		httpio.WriteJSON(w, http.StatusOK, out)
	}
}

func putPayerEmail(invoices *invoice.Service, emails *mid.Buckets) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Email string `json:"email"`
		}
		if err := httpio.DecodeJSON(w, r, &body); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		allow := func() time.Duration { return emails.Wait(mid.Everyone(r)) }
		kept, err := invoices.SetPayerEmail(r.Context(), r.PathValue("payToken"), body.Email, allow)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		httpio.WriteJSON(w, http.StatusOK, map[string]string{"email": kept})
	}
}

func putPick(invoices *invoice.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			OptionID string `json:"optionId"`
		}
		if err := httpio.DecodeJSON(w, r, &body); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		if err := invoices.PickOption(r.Context(), r.PathValue("payToken"), body.OptionID); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

// The web app asks before it lets a page frame /embed.
func embedAllowed(invoices *invoice.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		allowed, err := invoices.EmbedAllowed(r.Context(), r.PathValue("payToken"), r.URL.Query().Get("origin"))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		httpio.WriteJSON(w, http.StatusOK, struct {
			Allowed bool `json:"allowed"`
		}{allowed})
	}
}

func countView(invoices *invoice.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := invoices.CountView(r.Context(), r.PathValue("payToken")); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

// The whole editable set: a missing, null or blank field clears it.
func putDetails(invoices *invoice.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Memo        string `json:"memo"`
			ClientEmail string `json:"clientEmail"`
			ReturnURL   string `json:"returnUrl"`
			Reference   string `json:"reference"`
			Note        string `json:"note"`
			DueDate     string `json:"dueDate"`
		}
		if err := httpio.DecodeJSON(w, r, &body); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		if err := invoices.Edit(r.Context(), r.PathValue("profileId"), r.PathValue("invoiceId"),
			invoice.Editable{Memo: body.Memo, ClientEmail: body.ClientEmail, ReturnURL: body.ReturnURL,
				Reference: body.Reference, Note: body.Note, DueDate: body.DueDate}); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

func reopenInvoice(invoices *invoice.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		inv, err := invoices.Reopen(r.Context(), r.PathValue("profileId"), r.PathValue("invoiceId"))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		httpio.WriteJSON(w, http.StatusOK, toOwnerInvoiceJSON(inv))
	}
}

func listWebhookEvents(invoices *invoice.Service, hooks *webhook.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		limit := webhook.DefaultEventsPage
		if v := q.Get("limit"); v != "" {
			n, err := strconv.Atoi(v)
			if err != nil {
				httpio.WriteError(w, r, fmt.Errorf("%w: limit must be a number", webhook.ErrInvalid))
				return
			}
			limit = n
		}
		profileID := r.PathValue("profileId")
		access := mid.ProfileAccess(r)
		page, err := hooks.Events(r.Context(), profileID, access.Stores, access.Livemode, q.Get("type"), q.Get("cursor"),
			limit)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		out := struct {
			Items      []webhookEventJSON `json:"items"`
			NextCursor *string            `json:"nextCursor"`
		}{Items: make([]webhookEventJSON, 0, len(page.Events)), NextCursor: httpio.OrNull(page.NextCursor)}
		if len(page.Events) > 0 {
			seen := make(map[string]struct{}, len(page.Events))
			ids := make([]string, 0, len(page.Events))
			for _, e := range page.Events {
				if _, ok := seen[e.InvoiceID]; !ok {
					seen[e.InvoiceID] = struct{}{}
					ids = append(ids, e.InvoiceID)
				}
			}
			byID, err := invoices.GetManyOfProfile(r.Context(), profileID, ids)
			if err != nil {
				httpio.WriteError(w, r, err)
				return
			}
			for _, e := range page.Events {
				inv, ok := byID[e.InvoiceID]
				if !ok {
					httpio.WriteError(w, r, invoice.ErrNotFound)
					return
				}
				out.Items = append(out.Items, toWebhookEventJSON(e, inv))
			}
		}
		httpio.WriteJSON(w, http.StatusOK, out)
	}
}
