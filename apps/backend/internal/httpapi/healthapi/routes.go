package healthapi

import (
	"net/http"

	"github.com/forwend/forwend/apps/backend/internal/status"
	"github.com/jackc/pgx/v5/pgxpool"
)

func Routes(mux *http.ServeMux, pool *pgxpool.Pool, services *status.Service) {
	mux.HandleFunc("GET /healthz", health(pool))
	mux.HandleFunc("GET /v1/status", report(services))
}
