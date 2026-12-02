package tests

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"

	"github.com/forwend/forwend/apps/backend/internal/database"
	"github.com/forwend/forwend/apps/backend/internal/database/databasetest"
	"github.com/forwend/forwend/apps/backend/internal/httpapi"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
)

func TestHealthz(t *testing.T) {
	t.Parallel()
	pool, err := database.Open(context.Background(), databasetest.New(t))
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(httpapi.NewMux(pool, nil, nil, nil, nil, nil, "", 0, nil, false, invoice.Pricing{}, nil, nil))
	defer server.Close()

	res, err := http.Get(server.URL + "/healthz")
	if err != nil {
		t.Fatal(err)
	}
	body, err := io.ReadAll(res.Body)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusOK || string(body) != `{"status":"ok"}` {
		t.Fatalf("got %d %q", res.StatusCode, body)
	}
	if res.Header.Get("Cache-Control") != "no-store" || res.Header.Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("headers %v, want no-store and nosniff", res.Header)
	}

	pool.Close()
	res, err = http.Get(server.URL + "/healthz")
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusServiceUnavailable {
		t.Fatalf("closed database: got %d, want 503", res.StatusCode)
	}
}

func TestStatusIsPublicAndNamesEveryService(t *testing.T) {
	t.Parallel()
	pool, err := database.Open(context.Background(), databasetest.Migrated(t, database.Migrate))
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(httpapi.NewMux(pool, nil, nil, nil, nil, nil, "", 0, nil, false, invoice.Pricing{}, nil, nil))
	defer server.Close()

	res, err := http.Get(server.URL + "/v1/status") // no key: anyone may read it
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	var got struct {
		Status     string `json:"status"`
		UpdatedAt  string `json:"updatedAt"`
		Components []struct {
			ID, Name, Status string
			Networks         []struct {
				ChainID  uint64 `json:"chainId"`
				Name     string
				Livemode bool
				Status   string
			}
		}
	}
	if err := json.NewDecoder(res.Body).Decode(&got); err != nil {
		t.Fatal(err)
	}
	if res.StatusCode != http.StatusOK || res.Header.Get("Cache-Control") != "public, max-age=15" {
		t.Fatalf("got %d, Cache-Control %q", res.StatusCode, res.Header.Get("Cache-Control"))
	}
	var ids []string
	states := map[string]string{}
	for _, c := range got.Components {
		ids = append(ids, c.ID)
		states[c.ID] = c.Status
	}
	want := []string{"api", "payment_detection", "settlement", "agent_payments", "cross_chain", "webhooks", "email", "prices"}
	if !slices.Equal(ids, want) || got.UpdatedAt == "" {
		t.Fatalf("components %v, updatedAt %q", ids, got.UpdatedAt)
	}
	// This server runs no facilitator, no cross-chain, no webhook key and no worker or signer.
	for id, state := range map[string]string{"api": "operational", "agent_payments": "off", "cross_chain": "off",
		"webhooks": "off", "email": "off", "settlement": "outage"} {
		if states[id] != state {
			t.Fatalf("%s: %s, want %s", id, states[id], state)
		}
	}
	if got.Status != "outage" {
		t.Fatalf("overall %s, want outage while settlement is down", got.Status)
	}
}
