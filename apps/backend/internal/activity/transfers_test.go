package activity

import (
	"context"
	"fmt"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/database/databasetest"
	"github.com/forwend/forwend/apps/backend/internal/search"
	"github.com/jackc/pgx/v5/pgxpool"
)

func addTransfer(t *testing.T, pool *pgxpool.Pool, wallet string, n int, blockTime int64, direction, status string) string {
	t.Helper()
	hash := fmt.Sprintf("0x%064x", n)
	exec(t, pool, `INSERT INTO wallet_transfers (chain_id, chain_family, token_contract, wallet_address, direction,
		    counterparty, tx_hash, log_index, block_hash, block_number, block_time, amount, status)
		VALUES (84532, 'evm', $1, $2, $3, $4, $5, 0, $5, $6, $7, 1000000, $8)`,
		usdc, wallet, direction, payer, hash, n, blockTime, status)
	return hash
}

func TestTransfersReadSendsThroughTheirIndex(t *testing.T) {
	pool := open(t)
	const mine = "0x000000000000000000000000000000000000000a"
	var profile string
	if err := pool.QueryRow(context.Background(), `
		WITH c AS (INSERT INTO chains (chain_id, chain_family, name, enabled) VALUES (84532, 'evm', 'base-sepolia', true) ON CONFLICT (chain_id) DO UPDATE SET enabled = true),
		     tk AS (INSERT INTO tokens (chain_id, chain_family, contract, symbol, decimals, enabled)
		            VALUES (84532, 'evm', $1, 'USDC', 6, true)),
		     u AS (INSERT INTO users (privy_user_id) VALUES ('did:privy:alice') RETURNING id),
		     p AS (INSERT INTO profiles (user_id, kind) SELECT id, 'personal' FROM u RETURNING id),
		     w AS (INSERT INTO profile_wallets (profile_id, provider, provider_wallet_id, chain_family, address)
		           SELECT id, 'privy', 'w1', 'evm', $2 FROM p)
		SELECT id::text FROM p`, usdc, mine).Scan(&profile); err != nil {
		t.Fatal(err)
	}
	addTransfer(t, pool, mine, 1, 100, "out", "confirmed")
	plans := databasetest.Plans(t, pool.Config().ConnString(), func(p *pgxpool.Pool) {
		if _, err := NewService(p).Transfers(context.Background(), profile, "", DefaultLimit, "", search.Query{}); err != nil {
			t.Fatal(err)
		}
	})
	if !strings.Contains(plans, "sends_tx") || !strings.Contains(plans, "sends_unsigned_approved") {
		t.Fatalf("transfers don't read sends through sends_tx and sends_unsigned_approved:\n%s", plans)
	}
}

func TestTransfersNewestFirstInPages(t *testing.T) {
	pool := open(t)
	const mine, theirs = "0x000000000000000000000000000000000000000a", "0x000000000000000000000000000000000000000b"
	var profile, other, empty string
	if err := pool.QueryRow(context.Background(), `
		WITH c AS (INSERT INTO chains (chain_id, chain_family, name, enabled) VALUES (84532, 'evm', 'base-sepolia', true) ON CONFLICT (chain_id) DO UPDATE SET enabled = true),
		     tk AS (INSERT INTO tokens (chain_id, chain_family, contract, symbol, decimals, enabled)
		            VALUES (84532, 'evm', $1, 'USDC', 6, true)),
		     u AS (INSERT INTO users (privy_user_id) VALUES ('did:privy:alice') RETURNING id),
		     p AS (INSERT INTO profiles (user_id, kind) SELECT id, 'personal' FROM u RETURNING id),
		     o AS (INSERT INTO profiles (user_id, kind) SELECT id, 'merchant' FROM u RETURNING id),
		     e AS (INSERT INTO profiles (user_id, kind) SELECT id, 'freelancer' FROM u RETURNING id),
		     w AS (INSERT INTO profile_wallets (profile_id, provider, provider_wallet_id, chain_family, address)
		           SELECT id, 'privy', 'w1', 'evm', $2 FROM p UNION ALL SELECT id, 'privy', 'w2', 'evm', $3 FROM o)
		SELECT (SELECT id::text FROM p), (SELECT id::text FROM o), (SELECT id::text FROM e)`, usdc, mine, theirs).
		Scan(&profile, &other, &empty); err != nil {
		t.Fatal(err)
	}
	s := NewService(pool)
	ctx := context.Background()

	if first, err := s.Transfers(ctx, empty, "", DefaultLimit, "", search.Query{}); err != nil || len(first.Items) != 0 || first.NextCursor != "" {
		t.Fatalf("new profile: %+v, %v; want an empty list", first, err)
	}

	a := addTransfer(t, pool, mine, 1, 100, "in", "confirmed")
	b := addTransfer(t, pool, mine, 2, 200, "out", "detected")
	c := addTransfer(t, pool, mine, 3, 200, "in", "confirmed") // same time as b: the later row comes first
	addTransfer(t, pool, mine, 4, 300, "in", "reorged")
	addTransfer(t, pool, theirs, 5, 400, "in", "confirmed")
	d := addTransfer(t, pool, mine, 6, 500, "out", "confirmed")
	addTransfer(t, pool, theirs, 6, 500, "in", "confirmed")
	want := []string{"out " + d, "in " + c, "out " + b, "in " + a}

	for limit := 1; limit <= len(want); limit++ {
		var got []string
		cursor := ""
		for pages := 1; ; pages++ {
			if pages > len(want) {
				t.Fatalf("limit %d: more than %d pages", limit, len(want))
			}
			page, err := s.Transfers(ctx, profile, cursor, limit, "", search.Query{})
			if err != nil {
				t.Fatal(err)
			}
			for _, it := range page.Items {
				got = append(got, it.Direction+" "+it.TxHash)
			}
			if cursor = page.NextCursor; cursor == "" {
				if wantPages := (len(want) + limit - 1) / limit; pages != wantPages {
					t.Fatalf("limit %d: %d pages, want %d", limit, pages, wantPages)
				}
				break
			}
		}
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("limit %d: got %v\nwant %v", limit, got, want)
		}
	}

	theirsPage, err := s.Transfers(ctx, other, "", DefaultLimit, "", search.Query{})
	if err != nil || len(theirsPage.Items) != 2 || theirsPage.Items[0].Direction != "in" || theirsPage.Items[0].TxHash != d {
		t.Fatalf("the other profile: %+v, %v; want the transfer between the wallets as in, then its own", theirsPage, err)
	}

	top, _ := s.Transfers(ctx, profile, "", 3, "", search.Query{})
	if it := top.Items[2]; it.Status != "detected" || it.Amount.Int64() != 1000000 || it.Counterparty != payer ||
		it.ChainID != 84532 || it.Token != usdc || it.Symbol != "USDC" || it.Decimals != 6 ||
		it.LogIndex != 0 || !it.At.Equal(time.Unix(200, 0)) {
		t.Fatalf("transfer item %+v", it)
	}
}

func TestSmallIncomingTransfersAreNotListed(t *testing.T) {
	pool := open(t)
	ctx := context.Background()
	const mine, sibling = "0x000000000000000000000000000000000000000a", "0x000000000000000000000000000000000000000b"
	var profile string
	if err := pool.QueryRow(ctx, `
		WITH c AS (INSERT INTO chains (chain_id, chain_family, name, enabled) VALUES (84532, 'evm', 'base-sepolia', true) ON CONFLICT (chain_id) DO UPDATE SET enabled = true),
		     tk AS (INSERT INTO tokens (chain_id, chain_family, contract, symbol, decimals, enabled)
		            VALUES (84532, 'evm', $1, 'USDC', 6, true)),
		     u AS (INSERT INTO users (privy_user_id) VALUES ('did:privy:alice') RETURNING id),
		     p AS (INSERT INTO profiles (user_id, kind) SELECT id, 'personal' FROM u RETURNING id),
		     o AS (INSERT INTO profiles (user_id, kind) SELECT id, 'merchant' FROM u RETURNING id),
		     w AS (INSERT INTO profile_wallets (profile_id, provider, provider_wallet_id, chain_family, address)
		           SELECT id, 'privy', 'w1', 'evm', $2 FROM p UNION ALL SELECT id, 'privy', 'w2', 'evm', $3 FROM o)
		SELECT id::text FROM p`, usdc, mine, sibling).Scan(&profile); err != nil {
		t.Fatal(err)
	}
	add := func(n int, direction, from string, amount int64) {
		exec(t, pool, `INSERT INTO wallet_transfers (chain_id, chain_family, token_contract, wallet_address, direction,
			    counterparty, tx_hash, log_index, block_hash, block_number, block_time, amount, status)
			VALUES (84532, 'evm', $1, $2, $3, $4, $5, 0, $5, $6, $6, $7, 'confirmed')`,
			usdc, mine, direction, from, fmt.Sprintf("0x%064x", n), n, amount)
	}
	add(1, "in", payer, 99999)
	add(2, "in", payer, 100000)
	add(3, "out", payer, 1)
	add(4, "in", sibling, 1)
	// An AI agent's 0.01 USD x402 payment, which Forwend verified and settled, is a payment, not spam.
	add(5, "in", payer, 10000)
	exec(t, pool, `INSERT INTO x402_payments (profile_id, livemode, chain_id, token_contract, payer, pay_to, amount,
		    nonce, resource, description, payload, requirements, status, tx_hash, idempotency_key, request_hash, settled_at)
		VALUES ($1, false, 84532, $2, $3, $4, 10000, $5, 'https://api.example/weather', '', '{}', '{}', 'settled', $6,
		    'k', '\x00', now())`, profile, usdc, payer, mine, fmt.Sprintf("0x%064x", 1), fmt.Sprintf("0x%064x", 5))
	// The same transaction's other 0.01 USD transfer, from another sender, is not the agent's payment.
	exec(t, pool, `INSERT INTO wallet_transfers (chain_id, chain_family, token_contract, wallet_address, direction,
		    counterparty, tx_hash, log_index, block_hash, block_number, block_time, amount, status)
		VALUES (84532, 'evm', $1, $2, 'in', '0x00000000000000000000000000000000000000ff', $3, 1, $3, 5, 5, 10000,
		    'confirmed')`, usdc, mine, fmt.Sprintf("0x%064x", 5))
	page, err := NewService(pool).Transfers(ctx, profile, "", DefaultLimit, "", search.Query{})
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, tr := range page.Items {
		got = append(got, fmt.Sprintf("%s %s", tr.Direction, tr.Amount))
	}
	if want := []string{"in 10000", "in 1", "out 1", "in 100000"}; !slices.Equal(got, want) {
		t.Fatalf("listed %q, want %q", got, want)
	}
}

func TestIncomingSinceCountsWhatTheListShowsUpToTheCap(t *testing.T) {
	pool := open(t)
	ctx := context.Background()
	const mine, sibling = "0x000000000000000000000000000000000000000a", "0x000000000000000000000000000000000000000b"
	var profile string
	if err := pool.QueryRow(ctx, `
		WITH c AS (INSERT INTO chains (chain_id, chain_family, name, enabled) VALUES (84532, 'evm', 'base-sepolia', true) ON CONFLICT (chain_id) DO UPDATE SET enabled = true),
		     tk AS (INSERT INTO tokens (chain_id, chain_family, contract, symbol, decimals, enabled)
		            VALUES (84532, 'evm', $1, 'USDC', 6, true)),
		     u AS (INSERT INTO users (privy_user_id) VALUES ('did:privy:alice') RETURNING id),
		     p AS (INSERT INTO profiles (user_id, kind) SELECT id, 'personal' FROM u RETURNING id),
		     o AS (INSERT INTO profiles (user_id, kind) SELECT id, 'merchant' FROM u RETURNING id),
		     w AS (INSERT INTO profile_wallets (profile_id, provider, provider_wallet_id, chain_family, address)
		           SELECT id, 'privy', 'w1', 'evm', $2 FROM p UNION ALL SELECT id, 'privy', 'w2', 'evm', $3 FROM o)
		SELECT id::text FROM p`, usdc, mine, sibling).Scan(&profile); err != nil {
		t.Fatal(err)
	}
	add := func(n int, direction, from string, amount int64) {
		exec(t, pool, `INSERT INTO wallet_transfers (chain_id, chain_family, token_contract, wallet_address, direction,
			    counterparty, tx_hash, log_index, block_hash, block_number, block_time, amount, status)
			VALUES (84532, 'evm', $1, $2, $3, $4, $5, 0, $5, $6, $6, $7, 'confirmed')`,
			usdc, mine, direction, from, fmt.Sprintf("0x%064x", n), n, amount)
	}
	add(1, "in", payer, 99999) // dust: not listed
	add(2, "in", payer, 100000)
	add(3, "out", payer, 1)
	add(4, "in", sibling, 1) // dust from the user's own profile: listed
	s := NewService(pool)
	for _, c := range []struct {
		since int64
		want  int
	}{{0, 2}, {3, 1}, {5, 0}} {
		if got, more, err := s.IncomingSince(ctx, profile, time.Unix(c.since, 0)); err != nil || got != c.want || more {
			t.Fatalf("since %d: %d, more %v, %v; want %d", c.since, got, more, err, c.want)
		}
	}
	for n := 10; n < 10+IncomingCap+1; n++ {
		add(n, "in", payer, 100000)
	}
	if got, more, err := s.IncomingSince(ctx, profile, time.Unix(0, 0)); err != nil || got != IncomingCap || !more {
		t.Fatalf("past the cap: %d, more %v, %v; want %d and more", got, more, err, IncomingCap)
	}
}
