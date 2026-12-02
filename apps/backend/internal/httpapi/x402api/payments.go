package x402api

import (
	"net/http"

	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/mid"
	"github.com/forwend/forwend/apps/backend/internal/x402"
)

// caller records a payment against the caller's first store: a store key has exactly one.
func caller(r *http.Request) x402.Caller {
	access := mid.ProfileAccess(r)
	c := x402.Caller{ProfileID: r.PathValue("profileId"), Live: access.Livemode != nil && *access.Livemode,
		Stores: access.Stores}
	if len(access.Stores) > 0 {
		c.Store = access.Stores[0]
	}
	return c
}

func requirements(payments *x402.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		accepts, err := payments.Requirements(r.Context(), caller(r), r.URL.Query().Get("price"))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		if accepts == nil {
			accepts = []x402.Requirements{}
		}
		httpio.WriteJSON(w, http.StatusOK, map[string]any{"x402Version": x402.Version, "accepts": accepts})
	}
}

func pay(payments *x402.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		key, err := httpio.IdempotencyKey(r)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		var body payBody
		if err := httpio.DecodeJSON(w, r, &body); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		p, replay, err := payments.Pay(r.Context(), caller(r), key,
			x402.PayRequest{Signature: body.PaymentSignature, Price: body.Price, Resource: body.Resource})
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		status := http.StatusCreated
		if replay {
			status = http.StatusOK
		}
		httpio.WriteJSON(w, status, toJSON(p))
	}
}

func settle(payments *x402.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		p, err := payments.Settle(r.Context(), caller(r), r.PathValue("agentPaymentId"))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		out := toJSON(p)
		out.PaymentResponse = header(p.Response())
		httpio.WriteJSON(w, http.StatusOK, out)
	}
}

func release(payments *x402.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := payments.Release(r.Context(), caller(r), r.PathValue("agentPaymentId")); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

func list(payments *x402.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		limit, err := httpio.IntQuery(r, "limit", x402.DefaultPage)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		page, err := payments.List(r.Context(), caller(r), r.URL.Query().Get("cursor"), limit)
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		out := struct {
			Items      []paymentJSON `json:"items"`
			NextCursor *string       `json:"nextCursor"`
		}{Items: []paymentJSON{}, NextCursor: httpio.OrNull(page.NextCursor)}
		for _, p := range page.Payments {
			out.Items = append(out.Items, toJSON(p))
		}
		httpio.WriteJSON(w, http.StatusOK, out)
	}
}

func summary(payments *x402.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		sum, err := payments.Summary(r.Context(), caller(r))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		out := summaryJSON{Periods: []periodJSON{}, Routes: []routeJSON{}}
		for _, p := range sum.Periods {
			n, amounts := totalsJSON(p.Totals)
			out.Periods = append(out.Periods, periodJSON{Days: p.Days, Payments: n, Amounts: amounts})
		}
		for _, route := range sum.Routes {
			n, amounts := totalsJSON(route.Totals)
			out.Routes = append(out.Routes, routeJSON{URL: route.URL, Description: route.Description, Payments: n,
				Amounts: amounts})
		}
		httpio.WriteJSON(w, http.StatusOK, out)
	}
}
