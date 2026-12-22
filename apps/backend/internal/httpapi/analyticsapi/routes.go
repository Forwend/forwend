package analyticsapi

import (
	"net/http"

	"github.com/forwend/forwend/apps/backend/internal/analytics"
	"github.com/forwend/forwend/apps/backend/internal/auth"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/mid"
)

// Routes are the Analytics page's figures (R-266): one profile or store, or all of a person's profiles.
func Routes(mux *http.ServeMux, g mid.Guards, reports *analytics.Service, accesses *auth.Service) {
	mux.Handle("GET /v1/profiles/{profileId}/analytics", g.Can(auth.InvoicesRead)(ofProfile(reports)))
	mux.Handle("GET /v1/analytics", g.SignedIn(ofEveryProfile(reports, accesses)))
}
