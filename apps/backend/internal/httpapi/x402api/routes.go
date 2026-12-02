package x402api

import (
	"net/http"

	"github.com/forwend/forwend/apps/backend/internal/auth"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/mid"
	"github.com/forwend/forwend/apps/backend/internal/x402"
)

// Routes are agent payments (R-260): a merchant's server asks for the requirements of a price, then has Forwend
// verify the agent's payment, run its handler, and settle or release it.
func Routes(mux *http.ServeMux, g mid.Guards, payments *x402.Service) {
	mux.Handle("GET /v1/profiles/{profileId}/x402/requirements", g.Can(auth.InvoicesRead)(requirements(payments)))
	mux.Handle("POST /v1/profiles/{profileId}/x402/payments", g.Can(auth.InvoicesWrite)(pay(payments)))
	mux.Handle("GET /v1/profiles/{profileId}/x402/payments", g.Can(auth.InvoicesRead)(list(payments)))
	mux.Handle("GET /v1/profiles/{profileId}/x402/summary", g.Can(auth.InvoicesRead)(summary(payments)))
	mux.Handle("POST /v1/profiles/{profileId}/x402/payments/{agentPaymentId}/settle",
		g.Can(auth.InvoicesWrite)(settle(payments)))
	mux.Handle("POST /v1/profiles/{profileId}/x402/payments/{agentPaymentId}/release",
		g.Can(auth.InvoicesWrite)(release(payments)))
}
