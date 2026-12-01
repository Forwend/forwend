package invoiceapi

import (
	"net/http"
	"strconv"

	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
)

type feesJSON struct {
	Options []feeOptionJSON `json:"options"`
}

type feeOptionJSON struct {
	Decimals    int    `json:"decimals"`
	Price       string `json:"price"`
	NetworkFee  string `json:"networkFee"`
	PlatformFee string `json:"platformFee"`
}

func getFees(invoices *invoice.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		chainID, _ := strconv.ParseUint(q.Get("chainId"), 10, 64)
		quotes, err := invoices.QuoteFees(r.Context(), r.PathValue("profileId"), invoice.Request{ChainID: chainID,
			Token: q.Get("token"), Amount: q.Get("amount"), AmountUSD: q.Get("amountUsd"), FeesPaidBy: q.Get("feesPaidBy"),
			StoreID: q.Get("storeId")})
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		out := feesJSON{Options: []feeOptionJSON{}}
		for _, o := range quotes {
			out.Options = append(out.Options, feeOptionJSON{Decimals: o.Decimals, Price: o.Price.String(),
				NetworkFee: o.NetworkFee.String(), PlatformFee: o.PlatformFee.String()})
		}
		httpio.WriteJSON(w, http.StatusOK, out)
	}
}
