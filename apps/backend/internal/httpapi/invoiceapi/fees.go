package invoiceapi

import (
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/mid"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
	"github.com/forwend/forwend/apps/backend/internal/profile"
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
		var chainID uint64
		if raw := q.Get("chainId"); raw != "" {
			var err error
			if chainID, err = strconv.ParseUint(raw, 10, 64); err != nil {
				httpio.WriteError(w, r, fmt.Errorf("%w: chainId must be a positive integer", invoice.ErrInvalid))
				return
			}
		}
		access := mid.ProfileAccess(r)
		storeID := strings.ToLower(strings.TrimSpace(q.Get("storeId")))
		if access.Stores != nil {
			if storeID == "" {
				if len(access.Stores) == 0 {
					httpio.WriteError(w, r, profile.ErrStoreNotFound)
					return
				}
				storeID = access.Stores[0]
			} else if !access.InStores(storeID) {
				httpio.WriteError(w, r, profile.ErrStoreNotFound)
				return
			}
		}
		quotes, err := invoices.QuoteFees(r.Context(), r.PathValue("profileId"), invoice.Request{ChainID: chainID,
			Token: q.Get("token"), Amount: q.Get("amount"), AmountUSD: q.Get("amountUsd"), FeesPaidBy: q.Get("feesPaidBy"),
			StoreID: storeID, Caller: invoice.Caller{Livemode: access.Livemode}})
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
