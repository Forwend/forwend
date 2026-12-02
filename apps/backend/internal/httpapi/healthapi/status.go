package healthapi

import (
	"net/http"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
	"github.com/forwend/forwend/apps/backend/internal/status"
)

type networkJSON struct {
	ChainID  uint64       `json:"chainId"`
	Name     string       `json:"name"`
	Livemode bool         `json:"livemode"`
	Status   status.State `json:"status"`
}

type componentJSON struct {
	ID       string        `json:"id"`
	Name     string        `json:"name"`
	Status   status.State  `json:"status"`
	Networks []networkJSON `json:"networks,omitempty"`
}

type reportJSON struct {
	Status     status.State    `json:"status"`
	UpdatedAt  time.Time       `json:"updatedAt"`
	Components []componentJSON `json:"components"`
}

// report is public: it names states, never errors, hosts or keys.
func report(services *status.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		got, err := services.Report(r.Context())
		if err != nil {
			httpio.WriteError(w, r, err)
			return
		}
		out := reportJSON{Status: got.Status, UpdatedAt: got.UpdatedAt, Components: []componentJSON{}}
		for _, c := range got.Components {
			component := componentJSON{ID: c.ID, Name: c.Name, Status: c.Status}
			for _, n := range c.Networks {
				component.Networks = append(component.Networks,
					networkJSON{ChainID: n.ChainID, Name: n.Name, Livemode: n.Live, Status: n.Status})
			}
			out.Components = append(out.Components, component)
		}
		w.Header().Set("Cache-Control", "public, max-age=15")
		httpio.WriteJSON(w, http.StatusOK, out)
	}
}
