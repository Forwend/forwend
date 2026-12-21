package invoiceapi

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/mid"
	"github.com/forwend/forwend/apps/backend/internal/intents"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
)

// Browsing tokens spends dry quotes; all invoices also share a budget of 1Click calls made with Forwend's key.
const (
	CrossTokensRate, CrossTokensBurst = 0.5, 10
	DryQuoteRate, DryQuoteBurst       = 1, 20
	QuoteRate, QuoteBurst             = 0.1, 5
	DryQuoteAllBurst                  = 20
	QuoteAllBurst                     = 10
	// Each owner's invoices take from the owner's own budget first, so one account can't empty the shared one.
	DryQuoteOwnerRate, DryQuoteOwnerBurst = 0.5, 12
	QuoteOwnerRate, QuoteOwnerBurst       = 0.1, 8
)

// The shared budgets' refill per second; vars so a test can stop the refill.
var DryQuoteAllRate, QuoteAllRate = 1.0, 0.2

type crossTokensJSON struct {
	Due      string           `json:"due"`
	Decimals int              `json:"decimals"`
	Tokens   []crossTokenJSON `json:"tokens"`
}

type crossTokenJSON struct {
	AssetID     string  `json:"assetId"`
	Blockchain  string  `json:"blockchain"`
	Symbol      string  `json:"symbol"`
	Decimals    int     `json:"decimals"`
	PriceUSD    string  `json:"priceUsd"`
	Estimate    *string `json:"estimate"`
	Minimum     *string `json:"minimum"` // least Base USDC base units
	CoingeckoID *string `json:"coingeckoId"`
}

// crossPriceJSON is a dry quote: what the payer would send, before an address is asked for.
type crossPriceJSON struct {
	AmountIn     string `json:"amountIn"`
	MinAmountIn  string `json:"minAmountIn"`
	AmountInUSD  string `json:"amountInUsd"`
	AmountOutUSD string `json:"amountOutUsd"`
	RefundFee    string `json:"refundFee"`
	TimeEstimate int64  `json:"timeEstimate"`
}

// crossQuoteJSON is a kept quote: the pay page reads the address and amounts from 1Click's signed answer.
type crossQuoteJSON struct {
	QuoteID    *string         `json:"quoteId"`
	ShownUntil *string         `json:"shownUntil"`
	Signed     json.RawMessage `json:"signed"`
}

func getCrossTokens(invoices *invoice.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		due, decimals, tokens, err := invoices.CrossChainTokens(r.Context(), r.PathValue("payToken"))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		out := crossTokensJSON{Due: due.String(), Decimals: decimals, Tokens: []crossTokenJSON{}}
		for _, t := range tokens {
			j := crossTokenJSON{AssetID: t.AssetID, Blockchain: t.Blockchain, Symbol: t.Symbol, Decimals: t.Decimals,
				PriceUSD: t.USD, Minimum: httpio.OrNull(t.Minimum), CoingeckoID: httpio.OrNull(t.CoingeckoID)}
			if t.Estimate != nil {
				j.Estimate = httpio.OrNull(t.Estimate.String())
			}
			out.Tokens = append(out.Tokens, j)
		}
		httpio.WriteJSON(w, http.StatusOK, out)
	}
}

func getCrossPrice(invoices *invoice.Service, owners, all *mid.Buckets) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		q, err := invoices.QuoteCrossChain(r.Context(), r.PathValue("payToken"), r.URL.Query().Get("originAsset"), "", true,
			false, mid.OwnerThenAll(r, owners, all))
		if quoteFailed(w, r, err) {
			return
		}
		httpio.WriteJSON(w, http.StatusOK, crossPriceJSON{AmountIn: q.AmountIn.String(),
			MinAmountIn: q.MinAmountIn.String(), AmountInUSD: q.AmountInUSD, AmountOutUSD: q.AmountOutUSD,
			RefundFee: q.RefundFee, TimeEstimate: q.TimeEstimate})
	}
}

func postCrossQuote(invoices *invoice.Service, owners, all *mid.Buckets) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			OriginAsset string `json:"originAsset"`
			RefundTo    string `json:"refundTo"`
			Preview     bool   `json:"preview"`
		}
		if err := httpio.DecodeJSON(w, r, &body); err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		q, err := invoices.QuoteCrossChain(r.Context(), r.PathValue("payToken"), body.OriginAsset, body.RefundTo, false,
			body.Preview, mid.OwnerThenAll(r, owners, all))
		if quoteFailed(w, r, err) {
			return
		}
		signed := json.RawMessage("null")
		if q.Signed != nil {
			signed = q.Signed
		}
		httpio.WriteJSON(w, http.StatusCreated, crossQuoteJSON{QuoteID: httpio.OrNull(q.ID),
			ShownUntil: httpio.OrNullTime(q.ShownUntil), Signed: signed})
	}
}

// quoteFailed writes the error of a failed quote, with the route's minimum when the amount is below it.
func quoteFailed(w http.ResponseWriter, r *http.Request, err error) bool {
	var below *intents.BelowMinimum
	if errors.As(err, &below) {
		httpio.WriteJSON(w, http.StatusUnprocessableEntity, map[string]map[string]string{"error": {
			"code": "below_minimum", "message": "this token's route needs a larger amount: choose another token",
			"minimum": below.Minimum}})
		return true
	}
	if err != nil {
		httpio.WriteError(w, r, err)
		return true
	}
	return false
}
