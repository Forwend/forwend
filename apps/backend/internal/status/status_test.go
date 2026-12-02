package status_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/forwend/forwend/apps/backend/internal/database"
	"github.com/forwend/forwend/apps/backend/internal/database/databasetest"
	"github.com/forwend/forwend/apps/backend/internal/status"
	"github.com/forwend/forwend/apps/backend/internal/x402"
)

func TestEachServiceIsJudgedByItsOwnSignal(t *testing.T) {
	ctx := context.Background()
	pool, err := database.Open(ctx, databasetest.Migrated(t, database.Migrate))
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	// Three networks: one scanned now, one 5 minutes ago, and one the watcher halted.
	exec(`UPDATE chains SET enabled = false`)
	exec(`INSERT INTO chains (chain_id, chain_family, name, enabled, livemode) VALUES (8453, 'evm', 'base', true, true),
		    (42161, 'evm', 'arbitrum', true, true), (84532, 'evm', 'base-sepolia', true, false)
		ON CONFLICT (chain_id) DO UPDATE SET enabled = true, livemode = excluded.livemode`)
	exec(`INSERT INTO chain_cursors (chain_id, last_scanned_block, last_finalized_block, updated_at, halted_at)
		VALUES (8453, 10, 9, now(), NULL), (42161, 10, 9, now() - interval '5 minutes', NULL), (84532, 10, 9, now(), now())`)
	exec(`INSERT INTO service_heartbeats (service, seen_at)
		VALUES ('signer', now()), ('webhooks', now() - interval '20 minutes'), ('email', now())`)
	exec(`INSERT INTO intents_tokens (asset_id, blockchain, symbol, decimals, fetched_at)
		VALUES ('nep141:usdc', 'base', 'USDC', 6, now() - interval '3 hours')`)
	exec(`INSERT INTO coin_prices (coin_id, usd, source_updated_at, fetched_at) VALUES ('usd-coin', 1, now(), now())
		ON CONFLICT (coin_id) DO UPDATE SET fetched_at = now()`)
	// An email due 20 minutes ago that never went out, and one scheduled for later, which is not late.
	var user string
	if err := pool.QueryRow(ctx, `INSERT INTO users (privy_user_id) VALUES ('did:privy:status') RETURNING id::text`).
		Scan(&user); err != nil {
		t.Fatal(err)
	}
	exec(`INSERT INTO outbox_events (kind, user_id, payload, created_at, next_attempt_at)
		VALUES ('account.welcome', $1, '{}', now() - interval '20 minutes', now() - interval '20 minutes')`, user)
	down := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusBadGateway)
	}))
	defer down.Close()
	facilitator, err := x402.NewFacilitator(down.URL, "", "", true)
	if err != nil {
		t.Fatal(err)
	}

	s := status.NewService(pool, facilitator, true, true)
	s.CacheFor = 0
	// Payment detection is judged by the live networks: the halted testnet is listed, but its outage stays its own.
	check(t, s, status.Outage, map[string]status.State{
		"api": status.Operational, "payment_detection": status.Degraded, "settlement": status.Operational,
		"agent_payments": status.Outage, "cross_chain": status.Outage, "webhooks": status.Outage,
		"email": status.Degraded, "prices": status.Operational,
	}, map[uint64]status.State{8453: status.Operational, 42161: status.Degraded, 84532: status.Outage})

	// Turned off, unhalted, delivered; the signer last seen 5 minutes ago.
	exec(`UPDATE chain_cursors SET halted_at = NULL, updated_at = now()`)
	exec(`UPDATE outbox_events SET published_at = now()`)
	exec(`DELETE FROM service_heartbeats WHERE service = 'email'`)
	exec(`UPDATE service_heartbeats SET seen_at = now() - interval '5 minutes' WHERE service = 'signer'`)
	off := status.NewService(pool, nil, false, false)
	off.CacheFor = 0
	check(t, off, status.Degraded, map[string]status.State{
		"api": status.Operational, "payment_detection": status.Operational, "settlement": status.Degraded,
		"agent_payments": status.Off, "cross_chain": status.Off, "webhooks": status.Off, "email": status.Off,
		"prices": status.Operational,
	}, map[uint64]status.State{8453: status.Operational, 42161: status.Operational, 84532: status.Operational})
}

func check(t *testing.T, s *status.Service, overall status.State, want map[string]status.State,
	networks map[uint64]status.State) {
	t.Helper()
	r, err := s.Report(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if r.Status != overall {
		t.Errorf("overall %s, want %s", r.Status, overall)
	}
	if len(r.Components) != len(want) {
		t.Errorf("%d components, want %d", len(r.Components), len(want))
	}
	for _, c := range r.Components {
		if c.Status != want[c.ID] || c.Name == "" {
			t.Errorf("%s (%q): %s, want %s", c.ID, c.Name, c.Status, want[c.ID])
		}
		if c.ID != "payment_detection" {
			continue
		}
		if len(c.Networks) != len(networks) {
			t.Errorf("%d networks, want %d", len(c.Networks), len(networks))
		}
		for _, n := range c.Networks {
			if n.Status != networks[n.ChainID] || n.Name == "" {
				t.Errorf("network %d (%q): %s, want %s", n.ChainID, n.Name, n.Status, networks[n.ChainID])
			}
		}
	}
}

// A caller that leaves while its request refreshes the shared report must not leave an outage for everyone.
func TestALeavingCallerCannotCacheAnOutage(t *testing.T) {
	ctx := context.Background()
	pool, err := database.Open(ctx, databasetest.Migrated(t, database.Migrate))
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	s := status.NewService(pool, nil, false, false)
	gone, cancel := context.WithCancel(ctx)
	cancel()
	for _, c := range []context.Context{gone, ctx} {
		r, err := s.Report(c)
		if err != nil {
			t.Fatal(err)
		}
		if r.Components[0].ID != "api" || r.Components[0].Status != status.Operational {
			t.Fatalf("api %s after a caller left, want operational", r.Components[0].Status)
		}
	}
}
