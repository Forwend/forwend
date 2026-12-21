package chain

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/chaintest"
	"github.com/forwend/forwend/apps/backend/internal/database"
	"github.com/forwend/forwend/apps/backend/internal/database/databasetest"
)

func TestRPCBudgetIsSharedAcrossProcessesAndChainHosts(t *testing.T) {
	ctx := context.Background()
	url := databasetest.Migrated(t, database.Migrate)
	db, err := database.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	first, err := NewBudget(ctx, db, 10, MoneyShare)
	if err != nil {
		t.Fatal(err)
	}
	defer first.Close()
	second, err := NewBudget(ctx, db, 10, MoneyShare)
	if err != nil {
		t.Fatal(err)
	}
	defer second.Close()
	base, arb := "shared-account", "shared-account"
	start := time.Now()
	if err := first.wait(ctx, base, []byte(`{"method":"eth_getLogs"}`)); err != nil {
		t.Fatal(err)
	}
	if err := second.wait(ctx, arb, []byte(`[{"method":"eth_call"},{"method":"eth_call"}]`)); err != nil {
		t.Fatal(err)
	}
	if err := first.wait(ctx, base, []byte(`{"method":"eth_chainId"}`)); err != nil {
		t.Fatal(err)
	}
	if elapsed := time.Since(start); elapsed < 500*time.Millisecond {
		t.Fatalf("weighted reads took %v, want >= 500ms", elapsed)
	}
	var bucket string
	var count int
	if err := db.QueryRow(ctx, "SELECT count(*), min(bucket) FROM rpc_budgets").Scan(&count, &bucket); err != nil {
		t.Fatal(err)
	}
	if count != 1 || strings.Contains(bucket, "secret") || len(bucket) != 64 {
		t.Fatalf("stored %d buckets with unsafe key %q", count, bucket)
	}
	if _, err := db.Exec(ctx, "UPDATE rpc_budgets SET next_at = now() + interval '1 minute'"); err != nil {
		t.Fatal(err)
	}
	short, cancel := context.WithTimeout(ctx, 20*time.Millisecond)
	defer cancel()
	if err := second.wait(short, base, []byte(`{"method":"eth_call"}`)); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("full budget returned %v, want deadline", err)
	}
	if budgetKey(base) == budgetKey("other-account") {
		t.Fatal("different budget groups share a bucket")
	}
	a := chaintest.Start(t)
	proxy := a.Proxy()
	r, err := NewRPCs(testSpec(chaintest.ChainID, proxy.URL, a.URL), 1000, first)
	if err != nil {
		t.Fatal(err)
	}
	defer r.Close()
	if _, err := db.Exec(ctx, "DROP TABLE rpc_budgets"); err != nil {
		t.Fatal(err)
	}
	if _, err := tryNumber(ctx, r.Client); err == nil {
		t.Fatal("database failure bypassed the shared budget")
	}
	if len(proxy.Calls()) != 0 {
		t.Fatal("database failure still sent an RPC request")
	}
	if failures, _ := health(r, r.pool.endpoints[0]); failures != 0 {
		t.Fatal("budget failure marked the provider unhealthy")
	}
}

func TestAPIReadsCannotTakeTheMoneyPathsBudget(t *testing.T) {
	ctx := context.Background()
	url := databasetest.Migrated(t, database.Migrate)
	db, err := database.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	api, err := NewBudget(ctx, db, 10, APIShare)
	if err != nil {
		t.Fatal(err)
	}
	defer api.Close()
	money, err := NewBudget(ctx, db, 10, MoneyShare)
	if err != nil {
		t.Fatal(err)
	}
	defer money.Close()
	if err := api.wait(ctx, "shared-account", []byte(`{"method":"eth_getBlockReceipts"}`)); err != nil {
		t.Fatal(err)
	}
	short, cancel := context.WithTimeout(ctx, 50*time.Millisecond)
	defer cancel()
	if err := api.wait(short, "shared-account", []byte(`{"method":"eth_call"}`)); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("api past its share returned %v, want deadline", err)
	}
	bounded, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	if err := money.wait(bounded, "shared-account", []byte(`{"method":"eth_getLogs"}`)); err != nil {
		t.Fatalf("worker read behind a full api share: %v", err)
	}
	// The reservations, not the wall clock: a busy machine slows the database, never the order of the slots.
	var apiNext, moneyNext time.Time
	for key, next := range map[string]*time.Time{"api:shared-account": &apiNext, "money:shared-account": &moneyNext} {
		if err := db.QueryRow(ctx, `SELECT next_at FROM rpc_budgets WHERE bucket = $1`, budgetKey(key)).
			Scan(next); err != nil {
			t.Fatalf("%s bucket: %v", key, err)
		}
	}
	if !moneyNext.Before(apiNext) {
		t.Fatalf("worker read queued behind the api: its slot ends %v, the api's %v", moneyNext, apiNext)
	}
}

func TestEveryReservedUnitOfTheBudgetIsUsed(t *testing.T) {
	ctx := context.Background()
	db, err := database.Open(ctx, databasetest.Migrated(t, database.Migrate))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	b, err := NewBudget(ctx, db, 10, MoneyShare)
	if err != nil {
		t.Fatal(err)
	}
	defer b.Close()
	const round = `{"method":"eth_blockNumber"} {"method":"eth_getLogs"} {"method":"eth_getLogs"} {"method":"eth_getLogs"}`
	units, began := 0, time.Now()
	for range 2 {
		for _, call := range strings.Fields(round) {
			if err := b.wait(ctx, "account", []byte(call)); err != nil {
				t.Fatal(err)
			}
			units += requestCost([]byte(call))
		}
	}
	var next time.Time
	if err := db.QueryRow(ctx, "SELECT next_at FROM rpc_budgets").Scan(&next); err != nil {
		t.Fatal(err)
	}
	ideal := time.Duration(float64(units) / b.rate * float64(time.Second))
	if took := next.Sub(began); took > ideal*5/4 {
		t.Fatalf("one scanner's reads reserved %v of budget, want about %v", took, ideal)
	}
}

func TestAFullBudgetGroupLeavesTheRequestToAnotherProvider(t *testing.T) {
	ctx := context.Background()
	db, err := database.Open(ctx, databasetest.Migrated(t, database.Migrate))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	b, err := NewBudget(ctx, db, 10, MoneyShare)
	if err != nil {
		t.Fatal(err)
	}
	defer b.Close()
	a := chaintest.Start(t)
	full, free := a.Proxy(), a.Proxy()
	spec := testSpec(chaintest.ChainID, full.URL, free.URL)
	r, err := NewRPCs(spec, 1000, b)
	if err != nil {
		t.Fatal(err)
	}
	defer r.Close()
	// The slot starts just before the deadline: too late to send and be answered.
	if _, err := db.Exec(ctx, `INSERT INTO rpc_budgets (bucket, next_at) VALUES ($1, clock_timestamp() + interval '2.9 seconds')`,
		budgetKey("money:"+spec.Endpoints[0].BudgetGroup)); err != nil {
		t.Fatal(err)
	}
	proxyDelay := func(chaintest.Call) chaintest.Fault { time.Sleep(200 * time.Millisecond); return chaintest.Forward }
	full.Fail(proxyDelay)
	free.Fail(proxyDelay)
	short, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	if _, err := tryNumber(short, r.Client); err != nil {
		t.Fatalf("a read with one provider's budget full: %v", err)
	}
	if len(full.Calls()) != 0 || len(free.Calls()) == 0 {
		t.Fatalf("%d calls to the full provider and %d to the free one", len(full.Calls()), len(free.Calls()))
	}
	if failures, _ := health(r, r.pool.endpoints[0]); failures != 0 {
		t.Fatal("a full budget marked the provider unhealthy")
	}
}

func TestReadsMoveToTheProviderWithTheShorterBudgetQueue(t *testing.T) {
	ctx := context.Background()
	db, err := database.Open(ctx, databasetest.Migrated(t, database.Migrate))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	b, err := NewBudget(ctx, db, 10, MoneyShare)
	if err != nil {
		t.Fatal(err)
	}
	defer b.Close()
	a := chaintest.Start(t)
	busy, idle := a.Proxy(), a.Proxy()
	spec := testSpec(chaintest.ChainID, busy.URL, idle.URL)
	r, err := NewRPCs(spec, 1000, b)
	if err != nil {
		t.Fatal(err)
	}
	defer r.Close()
	if err := b.wait(ctx, spec.Endpoints[0].BudgetGroup, []byte(`{"method":"eth_getBlockReceipts"}`)); err != nil {
		t.Fatal(err)
	}
	if _, err := tryNumber(ctx, r.Client); err != nil {
		t.Fatal(err)
	}
	if len(busy.Calls()) != 0 || len(idle.Calls()) == 0 {
		t.Fatalf("%d calls queued behind the busy provider and %d went to the idle one", len(busy.Calls()), len(idle.Calls()))
	}
}
