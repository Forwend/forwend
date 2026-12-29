package profileapi

import (
	"net/http"

	"github.com/forwend/forwend/apps/backend/internal/auth"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/mid"
)

type recordJSON struct {
	ProfileID string `json:"profileId"`
	Livemode  *bool  `json:"livemode"`
}

func findRecord(accesses *auth.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		found, err := accesses.FindRecord(r.Context(), mid.SignedInUser(r), r.PathValue("kind"), r.PathValue("recordId"))
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		httpio.WriteJSON(w, http.StatusOK, recordJSON(found))
	}
}
