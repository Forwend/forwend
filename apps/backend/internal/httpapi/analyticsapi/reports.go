package analyticsapi

import (
	"fmt"
	"net/http"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/analytics"
	"github.com/forwend/forwend/apps/backend/internal/auth"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/mid"
	"github.com/jackc/pgx/v5/pgtype"
)

func ofProfile(reports *analytics.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		access, id := mid.ProfileAccess(r), r.PathValue("profileId")
		scope := analytics.Scope{Profiles: []string{id}, Stores: access.Stores,
			Live: access.Livemode != nil && *access.Livemode}
		storeID := r.URL.Query().Get("storeId")
		switch {
		case storeID != "":
			var store pgtype.UUID
			if store.Scan(storeID) != nil {
				httpio.WriteError(w, r, fmt.Errorf("%w: storeId must be a UUID", analytics.ErrInvalid))
				return
			}
			// A store out of the caller's reach has nothing to show, as in the payments list.
			scope.Stores = nil
			if access.InStores(store.String()) {
				scope.Stores = []string{store.String()}
			}
		case access.Stores == nil:
			scope.Whole = scope.Profiles
		}
		asked := analytics.Range(r.URL.Query().Get("range"))
		report, err := reports.Read(r.Context(), scope, asked, r.URL.Query().Get("timeZone"), time.Now())
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		out := toJSON(report, asked)
		out.Links = linksJSON(report.Links)
		if storeID == "" {
			out.Stores = storesJSON(report.Stores)
		}
		httpio.WriteJSON(w, http.StatusOK, out)
	}
}

// ofEveryProfile adds up the person's profiles in one mode, each within what their role reads there.
func ofEveryProfile(reports *analytics.Service, accesses *auth.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		livemode := r.URL.Query().Get("livemode")
		if livemode != "true" && livemode != "false" {
			httpio.WriteError(w, r, fmt.Errorf("%w: livemode must be true or false", analytics.ErrInvalid))
			return
		}
		list, err := accesses.Accesses(r.Context(), mid.SignedInUser(r))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		scope := analytics.Scope{Live: livemode == "true"}
		for _, a := range list {
			if !a.Can(auth.InvoicesRead) || *a.Livemode != scope.Live {
				continue
			}
			scope.Profiles = append(scope.Profiles, a.ProfileID)
			if a.Stores == nil {
				scope.Whole = append(scope.Whole, a.ProfileID)
			}
			scope.Stores = append(scope.Stores, a.Stores...)
		}
		asked := analytics.Range(r.URL.Query().Get("range"))
		report, err := reports.Read(r.Context(), scope, asked, r.URL.Query().Get("timeZone"), time.Now())
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		out := toJSON(report, asked)
		for _, p := range report.Profiles {
			out.Profiles = append(out.Profiles, profilePartJSON{ProfileID: p.Key, partJSON: toPart(p)})
		}
		httpio.WriteJSON(w, http.StatusOK, out)
	}
}
