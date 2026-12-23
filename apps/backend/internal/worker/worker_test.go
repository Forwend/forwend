package worker

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/ethereum/go-ethereum/ethclient"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/forwend/forwend/apps/backend/internal/chaintest"
	"github.com/forwend/forwend/apps/backend/internal/database"
	"github.com/forwend/forwend/apps/backend/internal/database/databasetest"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
	"github.com/forwend/forwend/apps/backend/internal/ledger"
	"github.com/forwend/forwend/apps/backend/internal/watcher"
	"github.com/jackc/pgx/v5/pgxpool"
)

const receive = "0x00000000000000000000000000000000000000aa"

func TestRoundSurvivesAnRPCGoing429MidRound(t *testing.T) {
	ctx := context.Background()
	a := chaintest.Start(t)
	token := a.DeployToken()
	a.Mint(token, "100000000")
	url := databasetest.Migrated(t, database.Migrate)
	pool, err := database.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if _, err := pool.Exec(ctx, `
		WITH c AS (INSERT INTO chains (chain_id, chain_family, name, enabled) VALUES ($1, 'evm', 'anvil', true)),
		     tk AS (INSERT INTO tokens (chain_id, chain_family, contract, symbol, decimals, enabled)
		            VALUES ($1, 'evm', $2, 'USDC', 6, true)),
		     u AS (INSERT INTO users (privy_user_id) VALUES ('did:privy:alice') RETURNING id),
		     p AS (INSERT INTO profiles (user_id, kind) SELECT id, 'freelancer' FROM u RETURNING id)
		INSERT INTO invoices (id, profile_id, chain_id, chain_family, token_contract, amount, expires_at, settle_deadline,
		    recipient_address, receive_method, factory_address, receive_address, idempotency_key, request_hash)
		SELECT '0x' || repeat('01', 32), id, $1, 'evm', $2, 5000000, 1800000000, 1800086400,
		    '0x1111111111111111111111111111111111111111', 'evm_create2', '0x2222222222222222222222222222222222222222',
		    $3, 'key-1', decode(repeat('00', 32), 'hex') FROM p`, chaintest.ChainID, token, receive); err != nil {
		t.Fatal(err)
	}

	limited := a.Proxy()
	w := New(pool, map[uint64]chain.Spec{chaintest.ChainID: {ChainID: chaintest.ChainID,
		AllowLoopback: true, Endpoints: []chain.Endpoint{{ID: "rpc-0", Provider: "provider-0", Role: chain.Primary, Tier: chain.Private, Priority: 0, URL: limited.URL, BudgetGroup: "budget-0"}, {ID: "rpc-1", Provider: "provider-1", Role: chain.Confirmation, Tier: chain.Public, Priority: 1, URL: a.URL, BudgetGroup: "budget-1"}, {ID: "rpc-2", Provider: "provider-2", Role: chain.Primary, Tier: chain.Public, Priority: 2, URL: strings.Replace(a.URL, "127.0.0.1", "localhost", 1), BudgetGroup: "budget-2"}}}}, 1000, nil)
	defer w.Close()
	w.Round(ctx)
	w.historical.Wait() // its log reads must not be the ones the RPC refuses below

	a.Transfer(token, receive, "5000000")
	a.Mine(2)
	earlier := len(limited.Calls())
	going := false
	limited.Fail(func(c chaintest.Call) chaintest.Fault {
		going = going || c.Method == "eth_getLogs"
		if going {
			return chaintest.HTTP429
		}
		return chaintest.Forward
	})
	w.Round(ctx)

	var status string
	if err := pool.QueryRow(ctx, "SELECT payment_status FROM invoices").Scan(&status); err != nil || status != "paid" {
		t.Fatalf("invoice %s (%v) after the round, want paid", status, err)
	}
	answered, refused := 0, 0
	for _, c := range limited.Calls()[earlier:] {
		if c.Fault == chaintest.HTTP429 {
			refused++
		} else {
			answered++
		}
	}
	if answered == 0 || refused == 0 {
		t.Fatalf("this round the RPC answered %d calls and refused %d; want it to go 429 mid-round", answered, refused)
	}
}

func TestRoundBooksRecordedMoneyWhenItsScanFails(t *testing.T) {
	ctx := context.Background()
	a := chaintest.Start(t)
	token := a.DeployToken()
	a.Mint(token, "100000000")
	url := databasetest.Migrated(t, database.Migrate)
	pool, err := database.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if _, err := pool.Exec(ctx, `
		WITH c AS (INSERT INTO chains (chain_id, chain_family, name, enabled) VALUES ($1, 'evm', 'anvil', true)),
		     tk AS (INSERT INTO tokens (chain_id, chain_family, contract, symbol, decimals, enabled)
		            VALUES ($1, 'evm', $2, 'USDC', 6, true)),
		     u AS (INSERT INTO users (privy_user_id) VALUES ('did:privy:alice') RETURNING id),
		     p AS (INSERT INTO profiles (user_id, kind) SELECT id, 'freelancer' FROM u RETURNING id)
		INSERT INTO invoices (id, profile_id, chain_id, chain_family, token_contract, amount, expires_at, settle_deadline,
		    recipient_address, receive_method, factory_address, receive_address, idempotency_key, request_hash)
		SELECT '0x' || repeat('01', 32), id, $1, 'evm', $2, 5000000, 1800000000, 1800086400,
		    '0x1111111111111111111111111111111111111111', 'evm_create2', '0x2222222222222222222222222222222222222222',
		    $3, 'key-1', decode(repeat('00', 32), 'hex') FROM p`, chaintest.ChainID, token, receive); err != nil {
		t.Fatal(err)
	}
	proxy := a.Proxy()
	w := New(pool, map[uint64]chain.Spec{chaintest.ChainID: {ChainID: chaintest.ChainID, AllowLoopback: true,
		Endpoints: []chain.Endpoint{{ID: "rpc-0", Provider: "provider-0", Role: chain.Primary, Tier: chain.Private,
			Priority: 0, URL: proxy.URL, BudgetGroup: "budget-0"}}}}, 1000, nil)
	defer w.Close()
	a.Transfer(token, receive, "5000000")
	a.Mine(2)
	proxy.Stale(func(c chaintest.Call) json.RawMessage { // the scans miss the deposit, below their confirmed head
		if c.Method == "eth_getLogs" {
			return json.RawMessage(`[]`)
		}
		return nil
	})
	w.Round(ctx)
	w.historical.Wait()
	proxy.Stale(nil)
	if _, err := pool.Exec(ctx, `INSERT INTO chain_transfers (chain_id, chain_family, token_contract, invoice_id, tx_hash,
		    log_index, block_hash, block_number, block_time, from_address, to_address, amount, status)
		SELECT $1, 'evm', $2, '0x' || repeat('01', 32), '0x' || repeat('0a', 32), 0, '0x' || repeat('0b', 32),
		    last_finalized_block, last_finalized_time, '0x00000000000000000000000000000000000000ff', $3, 5000000, 'confirmed'
		FROM chain_cursors WHERE chain_id = $1`, chaintest.ChainID, token, receive); err != nil {
		t.Fatal(err)
	}
	proxy.Fail(func(c chaintest.Call) chaintest.Fault {
		if c.Method == "eth_getLogs" {
			return chaintest.InternalError
		}
		return chaintest.Forward
	})
	w.Round(ctx)
	var status string
	if err := pool.QueryRow(ctx, "SELECT payment_status FROM invoices").Scan(&status); err != nil || status != "paid" {
		t.Fatalf("invoice %s (%v) after a round whose scan failed, want paid", status, err)
	}
}

func missedDeposit(t *testing.T, ctx context.Context, settleDeadline int64) (*pgxpool.Pool, *Worker, *chaintest.Anvil, func() string) {
	t.Helper()
	a := chaintest.Start(t)
	token := a.DeployToken()
	a.Mint(token, "100000000")
	url := databasetest.Migrated(t, database.Migrate)
	pool, err := database.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if _, err := pool.Exec(ctx, `
		WITH c AS (INSERT INTO chains (chain_id, chain_family, name, enabled) VALUES ($1, 'evm', 'anvil', true)),
		     tk AS (INSERT INTO tokens (chain_id, chain_family, contract, symbol, decimals, enabled)
		            VALUES ($1, 'evm', $2, 'USDC', 6, true)),
		     u AS (INSERT INTO users (privy_user_id) VALUES ('did:privy:alice') RETURNING id),
		     p AS (INSERT INTO profiles (user_id, kind) SELECT id, 'freelancer' FROM u RETURNING id)
		INSERT INTO invoices (id, profile_id, chain_id, chain_family, token_contract, amount, expires_at, settle_deadline,
		    recipient_address, receive_method, factory_address, receive_address, idempotency_key, request_hash, pay_token)
		SELECT $4, id, $1, 'evm', $2, 5000000, $5 - 86400, $5,
		    '0x1111111111111111111111111111111111111111', 'evm_create2', '0x2222222222222222222222222222222222222222',
		    $3, 'key-1', decode(repeat('00', 32), 'hex'), $6 FROM p`, chaintest.ChainID, token, receive, missedID,
		settleDeadline, missedToken); err != nil {
		t.Fatal(err)
	}
	w := New(pool, map[uint64]chain.Spec{chaintest.ChainID: {ChainID: chaintest.ChainID,
		AllowLoopback: true, Endpoints: []chain.Endpoint{{ID: "rpc-0", Provider: "provider-0", Role: chain.Primary, Tier: chain.Public, Priority: 0, URL: a.URL, BudgetGroup: "budget-0"}, {ID: "rpc-1", Provider: "provider-1", Role: chain.Confirmation, Tier: chain.Public, Priority: 1, URL: strings.Replace(a.URL, "127.0.0.1", "localhost", 1), BudgetGroup: "budget-1"}}}}, 1000, nil)
	t.Cleanup(w.Close)
	w.Round(ctx)
	// Round leaves the recovery scan running; it books the deposit this test has the scan miss.
	w.historical.Wait()
	a.Transfer(token, receive, "5000000")
	a.Mine(watcher.RescanDepth + 20)
	var moved uint64
	if err := pool.QueryRow(ctx, "SELECT last_finalized_block + $1 FROM chain_cursors", watcher.RescanDepth+10).
		Scan(&moved); err != nil {
		t.Fatal(err)
	}
	var head struct{ Hash string }
	if err := a.RPC.Call(&head, "eth_getBlockByNumber", hexutil.EncodeUint64(moved), false); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE chain_cursors SET last_scanned_block = $1, last_finalized_block = $1,
		last_finalized_hash = $2`, moved, head.Hash); err != nil {
		t.Fatal(err)
	}
	status := func() string {
		var s string
		if err := pool.QueryRow(ctx, "SELECT payment_status FROM invoices").Scan(&s); err != nil {
			t.Fatal(err)
		}
		return s
	}
	w.Round(ctx)
	if got := status(); got != "open" {
		t.Fatalf("before the recheck: invoice %s, want open (the scan never saw the deposit)", got)
	}
	return pool, w, a, status
}

const missedToken = "0101010101010101010101010101010101010101010101010101010101010101"

var missedID = crypto.Keccak256Hash(common.FromHex(missedToken)).Hex()

func recheck(t *testing.T, ctx context.Context, pool *pgxpool.Pool, a *chaintest.Anvil) invoice.Recheck {
	t.Helper()
	client, err := ethclient.Dial(a.URL)
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()
	found, err := invoice.NewService(pool).Recheck(ctx, missedToken,
		ledger.BalanceFrom(pool, map[uint64]*ethclient.Client{chaintest.ChainID: client}), func(string) time.Duration { return 0 })
	if err != nil {
		t.Fatal(err)
	}
	return found
}

func TestRecheckBooksADepositTheScanMissed(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	pool, w, a, status := missedDeposit(t, ctx, 1800086400)
	if found := recheck(t, ctx, pool, a); found.OnChain.Int64() != 5000000 || found.Recorded.Sign() != 0 || !found.Rescanning {
		t.Fatalf("recheck: %+v, want 5000000 on chain, none recorded, rescanning", found)
	}
	for status() != "paid" && ctx.Err() == nil {
		w.Round(ctx)
		time.Sleep(10 * time.Millisecond)
	}
	if got := status(); got != "paid" {
		t.Fatalf("after the recheck's rescan: invoice %s, want paid", got)
	}
	w.historical.Wait()
	var pending bool
	if err := pool.QueryRow(ctx, "SELECT rescan_requested_at IS NOT NULL FROM invoice_rechecks").Scan(&pending); err != nil || pending {
		t.Fatalf("rescan still asked: %v (%v)", pending, err)
	}
}

func TestRecheckLeavesInvoicesPastTheWatchWindow(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	pool, w, a, status := missedDeposit(t, ctx, 86401)
	if found := recheck(t, ctx, pool, a); !found.Rescanning {
		t.Fatalf("recheck: %+v, want a rescan asked (the api does not know the watch window)", found)
	}
	for ctx.Err() == nil {
		w.Round(ctx)
		var pending bool
		if err := pool.QueryRow(ctx, "SELECT rescan_requested_at IS NOT NULL FROM invoice_rechecks").Scan(&pending); err != nil {
			t.Fatal(err)
		}
		if !pending {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	var transfers int
	var pending bool
	if err := pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM chain_transfers),
		(SELECT rescan_requested_at IS NOT NULL FROM invoice_rechecks)`).Scan(&transfers, &pending); err != nil {
		t.Fatal(err)
	}
	if transfers != 0 || pending || status() != "open" {
		t.Fatalf("past the window: %d transfers recorded, rescan pending %v, invoice %s; want none, false, open",
			transfers, pending, status())
	}
}

func TestTickClosesADisabledChainsClients(t *testing.T) {
	ctx := t.Context()
	a := chaintest.Start(t)
	pool, err := database.Open(ctx, databasetest.Migrated(t, database.Migrate))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if _, err := pool.Exec(ctx, `INSERT INTO chains (chain_id, chain_family, name, enabled)
		VALUES ($1, 'evm', 'anvil', true)`, chaintest.ChainID); err != nil {
		t.Fatal(err)
	}
	w := New(pool, map[uint64]chain.Spec{chaintest.ChainID: {ChainID: chaintest.ChainID, AllowLoopback: true,
		Endpoints: []chain.Endpoint{{ID: "rpc-0", Provider: "provider-0", Role: chain.Primary, Tier: chain.Public,
			URL: a.URL, BudgetGroup: "budget-0"}}}}, 1000, nil)
	t.Cleanup(w.Close)
	tick := func() int {
		w.Round(ctx)
		w.historical.Wait()
		return len(w.chains)
	}
	if got := tick(); got != 1 {
		t.Fatalf("an enabled chain has %d clients, want 1", got)
	}
	if _, err := pool.Exec(ctx, "UPDATE chains SET enabled = false WHERE chain_id = $1", chaintest.ChainID); err != nil {
		t.Fatal(err)
	}
	if got := tick(); got != 0 {
		t.Fatalf("a disabled chain keeps %d clients, want 0", got)
	}
}

func TestDepositMadeWhileAChainWasHaltedIsBookedAfterTheHaltClears(t *testing.T) {
	ctx := context.Background()
	a := chaintest.Start(t)
	token := a.DeployToken()
	a.Mint(token, "100000000")
	pool, err := database.Open(ctx, databasetest.Migrated(t, database.Migrate))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if _, err := pool.Exec(ctx, `
		WITH c AS (INSERT INTO chains (chain_id, chain_family, name, enabled, confirm_tag)
		           VALUES ($1, 'evm', 'anvil', true, 'safe')),
		     tk AS (INSERT INTO tokens (chain_id, chain_family, contract, symbol, decimals, enabled)
		            VALUES ($1, 'evm', $2, 'USDC', 6, true)),
		     u AS (INSERT INTO users (privy_user_id) VALUES ('did:privy:alice') RETURNING id),
		     p AS (INSERT INTO profiles (user_id, kind) SELECT id, 'freelancer' FROM u RETURNING id)
		INSERT INTO invoices (id, profile_id, chain_id, chain_family, token_contract, amount, expires_at, settle_deadline,
		    recipient_address, receive_method, factory_address, receive_address, idempotency_key, request_hash)
		SELECT '0x' || repeat('01', 32), id, $1, 'evm', $2, 5000000, 1800000000, 1800086400,
		    '0x1111111111111111111111111111111111111111', 'evm_create2', '0x2222222222222222222222222222222222222222',
		    $3, 'key-1', decode(repeat('00', 32), 'hex') FROM p`, chaintest.ChainID, token, receive); err != nil {
		t.Fatal(err)
	}
	w := New(pool, map[uint64]chain.Spec{chaintest.ChainID: {ChainID: chaintest.ChainID, AllowLoopback: true,
		Endpoints: []chain.Endpoint{{ID: "rpc-0", Provider: "provider-0", Role: chain.Primary, Tier: chain.Private,
			Priority: 0, URL: a.URL, BudgetGroup: "budget-0"}}}}, 1000, nil)
	defer w.Close()
	w.Round(ctx)
	w.historical.Wait()
	if _, err := pool.Exec(ctx, `UPDATE chain_cursors SET halted_at = now(), last_finalized_hash = '0x' || repeat('ee', 32)`); err != nil {
		t.Fatal(err)
	}
	a.Transfer(token, receive, "5000000")
	a.Mine(5)
	status := func() (status string) {
		t.Helper()
		if err := pool.QueryRow(ctx, "SELECT payment_status FROM invoices").Scan(&status); err != nil {
			t.Fatal(err)
		}
		return status
	}
	w.alertedAt = time.Time{}
	w.haltCheckEvery = 10 * time.Millisecond
	w.Round(ctx) // the first round after the halt alerts, starts the check and closes the chain's jobs
	if got := status(); got != "open" {
		t.Fatalf("invoice %s on a halted chain, want open", got)
	}
	w.halts.Wait()
	w.Round(ctx)
	if got := status(); got != "paid" {
		t.Fatalf("invoice %s after the halt cleared, want paid", got)
	}
}
