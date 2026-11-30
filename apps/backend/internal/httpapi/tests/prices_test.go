package tests

import (
	"net/http"
	"reflect"
	"testing"
	"time"
)

func TestPrices(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	if r := e.call(t, "GET", "/v1/prices", "", "", ""); r.status != http.StatusUnauthorized || errorCode(r) != "unauthorized" {
		t.Fatalf("GET without a token: %d %v", r.status, r.body)
	}
	price := func(usd any) map[string]any {
		return map[string]any{"chainId": float64(84532), "token": usdc, "usd": usd}
	}
	if r := e.call(t, "GET", "/v1/prices", "did:privy:bob", "", ""); r.status != http.StatusOK ||
		!reflect.DeepEqual(r.body, map[string]any{"prices": []any{price(nil)}}) {
		t.Fatalf("GET before any read: %d %v", r.status, r.body)
	}
	fetched := time.Now().UTC().Truncate(time.Second)
	e.exec(t, `INSERT INTO coin_prices (coin_id, usd, source_updated_at, fetched_at) VALUES ('usd-coin', 0.999542, $1, $2)`,
		fetched.Add(-time.Minute), fetched)
	if r := e.call(t, "GET", "/v1/prices", "did:privy:alice", "", ""); r.status != http.StatusOK ||
		!reflect.DeepEqual(r.body, map[string]any{"prices": []any{price("0.999542")}}) {
		t.Fatalf("GET: %d %v", r.status, r.body)
	}
}
