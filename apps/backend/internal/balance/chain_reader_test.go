package balance

import (
	"context"
	"net"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/ethclient"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/forwend/forwend/apps/backend/internal/chaintest"
	"github.com/forwend/forwend/apps/backend/internal/database"
	"github.com/forwend/forwend/apps/backend/internal/database/databasetest"
	"github.com/forwend/forwend/apps/backend/internal/ledger"
)

const (
	usdc   = "0x036cbd53842c5426634e7929541ec2318f3dcf7e"
	holder = "0x1111111111111111111111111111111111111111"
	dead   = 999
)

func hung(t *testing.T) string {
	t.Helper()
	url, _ := hungCounting(t)
	return url
}

func hungCounting(t *testing.T) (string, *atomic.Int32) {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { l.Close() })
	var accepted atomic.Int32
	go func() {
		for {
			c, err := l.Accept()
			if err != nil {
				return
			}
			accepted.Add(1)
			t.Cleanup(func() { c.Close() })
		}
	}()
	return "http://" + l.Addr().String(), &accepted
}

func TestOneHungChainDoesNotBlockTheOthers(t *testing.T) {
	anvil := chaintest.Start(t)
	token := anvil.DeployToken()
	h := hung(t)
	c := NewChainReader(map[uint64]chain.Spec{
		chaintest.ChainID: {ChainID: chaintest.ChainID, AllowLoopback: true, ConfirmTag: "finalized", Endpoints: []chain.Endpoint{{ID: "rpc-0", Provider: "provider-0", Role: chain.Primary, Tier: chain.Public, Priority: 0, URL: anvil.URL, BudgetGroup: "budget-0"}, {ID: "rpc-1", Provider: "provider-1", Role: chain.Confirmation, Tier: chain.Public, Priority: 1, URL: strings.Replace(anvil.URL, "127.0.0.1", "localhost", 1), BudgetGroup: "budget-1"}}},
		dead:              {ChainID: dead, AllowLoopback: true, ConfirmTag: "finalized", Endpoints: []chain.Endpoint{{ID: "rpc-0", Provider: "provider-0", Role: chain.Primary, Tier: chain.Public, Priority: 0, URL: h, BudgetGroup: "budget-0"}, {ID: "rpc-1", Provider: "provider-1", Role: chain.Confirmation, Tier: chain.Public, Priority: 1, URL: strings.Replace(h, "127.0.0.1", "localhost", 1), BudgetGroup: "budget-1"}}},
	}, 1000, nil)
	ctx := context.Background()
	if _, _, err := c.Read(ctx, chaintest.ChainID, token, holder); err != nil {
		t.Fatal(err)
	}

	stuck := make(chan error, 1)
	go func() {
		ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
		defer cancel()
		_, _, err := c.Read(ctx, dead, usdc, holder)
		stuck <- err
	}()
	time.Sleep(200 * time.Millisecond)
	start := time.Now()
	if _, _, err := c.Read(ctx, chaintest.ChainID, token, holder); err != nil || time.Since(start) > time.Second {
		t.Fatalf("healthy chain while another hangs: %v after %v", err, time.Since(start))
	}
	if err := <-stuck; err == nil {
		t.Fatal("the hung chain gave a balance")
	}

	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	if _, _, err := c.Read(cancelled, chaintest.ChainID, token, holder); err == nil {
		t.Fatal("a cancelled read gave a balance")
	}
	start = time.Now()
	if _, _, err := c.Read(ctx, chaintest.ChainID, token, holder); err != nil || time.Since(start) > time.Second {
		t.Fatalf("read after a cancelled one: %v after %v", err, time.Since(start))
	}
}

func TestReadDuringAHungReadSharesItsFailure(t *testing.T) {
	h, accepted := hungCounting(t)
	c := NewChainReader(map[uint64]chain.Spec{
		dead: {ChainID: dead, AllowLoopback: true, ConfirmTag: "finalized", Endpoints: []chain.Endpoint{{ID: "rpc-0", Provider: "provider-0", Role: chain.Primary, Tier: chain.Public, Priority: 0, URL: h, BudgetGroup: "budget-0"}}},
	}, 1000, nil)
	ctx := context.Background()
	first, cancel := context.WithTimeout(ctx, 500*time.Millisecond)
	defer cancel()
	failed := make(chan error, 1)
	go func() {
		_, _, err := c.Read(first, dead, usdc, holder)
		failed <- err
	}()
	for began := time.Now(); accepted.Load() == 0; time.Sleep(time.Millisecond) {
		if time.Since(began) > 5*time.Second {
			t.Fatal("the first read never reached the RPC")
		}
	}
	second, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	start := time.Now()
	if _, _, err := c.Read(second, dead, usdc, holder); err == nil || time.Since(start) > 5*time.Second {
		t.Fatalf("second read: %v after %v; want the first read's failure", err, time.Since(start))
	}
	if err := <-failed; err == nil {
		t.Fatal("no error from a hung chain")
	}
	if n := accepted.Load(); n != 1 {
		t.Fatalf("%d connections to the hung RPC; want the second read to wait for the first", n)
	}
}

func TestBalanceIsReadAtTheRecordedHeadWhenItIsAheadOfTheTag(t *testing.T) {
	anvil := chaintest.Start(t)
	token := anvil.DeployToken()
	anvil.Mint(token, "5000000")
	anvil.Transfer(token, holder, "5000000")
	client, err := ethclient.Dial(anvil.URL)
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()
	latest, err := client.HeaderByNumber(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	c := NewChainReader(map[uint64]chain.Spec{
		chaintest.ChainID: {ChainID: chaintest.ChainID, AllowLoopback: true, ConfirmTag: "finalized", Endpoints: []chain.Endpoint{{ID: "rpc-0", Provider: "provider-0", Role: chain.Primary, Tier: chain.Public, Priority: 0, URL: anvil.URL, BudgetGroup: "budget-0"}}},
	}, 1000, nil)
	defer c.Close()
	// Arbitrum's batch head: the worker recorded the transfer's block, while the node's tag is still 2 blocks behind.
	c.Recorded = func(context.Context, uint64) (chain.Block, time.Time, error) {
		return chain.Block{Number: latest.Number.Uint64(), Hash: latest.Hash(), Time: latest.Time}, time.Now().Add(-time.Hour), nil
	}
	got, block, err := c.Read(t.Context(), chaintest.ChainID, token, holder)
	if err != nil || got.String() != "5000000" || block != latest.Number.Uint64() {
		t.Fatalf("balance %v at block %d, %v; want 5000000 at the recorded block %d", got, block, err, latest.Number)
	}
}

func TestANodeIsAskedForTheHeadOnlyWhenTheRecordedOneIsOld(t *testing.T) {
	anvil := chaintest.Start(t)
	token := anvil.DeployToken()
	anvil.Mint(token, "5000000")
	anvil.Transfer(token, holder, "2000000")
	client, err := ethclient.Dial(anvil.URL)
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()
	recorded, err := client.HeaderByNumber(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	anvil.Transfer(token, holder, "1000000")
	anvil.Mine(2)
	pool, err := database.Open(t.Context(), databasetest.Migrated(t, database.Migrate))
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if _, err := pool.Exec(t.Context(), `INSERT INTO chains (chain_id, chain_family, name, enabled)
		VALUES ($1, 'evm', 'anvil', true)`, chaintest.ChainID); err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string]struct {
		age     time.Duration
		balance string
		headers int
	}{
		"fresh": {5 * time.Second, "2000000", 0},
		"old":   {time.Hour, "3000000", 1},
	} {
		t.Run(name, func(t *testing.T) {
			proxy := anvil.Proxy()
			c := NewChainReader(map[uint64]chain.Spec{
				chaintest.ChainID: {ChainID: chaintest.ChainID, AllowLoopback: true, ConfirmTag: "finalized", Endpoints: []chain.Endpoint{{ID: "rpc-0", Provider: "provider-0", Role: chain.Primary, Tier: chain.Public, Priority: 0, URL: proxy.URL, BudgetGroup: "budget-0"}}},
			}, 1000, nil)
			defer c.Close()
			// The confirmed head's own time is old in both cases: only the scan's time says whether the worker keeps up.
			if _, err := pool.Exec(t.Context(), `INSERT INTO chain_cursors (chain_id, last_scanned_block, last_finalized_block,
				last_finalized_hash, last_finalized_time, last_scanned_time) VALUES ($1, $2, $2, $3, $4, $5)
				ON CONFLICT (chain_id) DO UPDATE SET last_scanned_time = excluded.last_scanned_time`, chaintest.ChainID,
				recorded.Number.Int64(), recorded.Hash().Hex(), time.Now().Add(-time.Hour).Unix(), time.Now().Add(-want.age).Unix()); err != nil {
				t.Fatal(err)
			}
			c.Recorded = func(ctx context.Context, chainID uint64) (chain.Block, time.Time, error) {
				return ledger.HeadAndScan(ctx, pool, chainID)
			}
			got, _, err := c.Read(t.Context(), chaintest.ChainID, token, holder)
			if err != nil || got.String() != want.balance {
				t.Fatalf("balance %v, %v; want %s", got, err, want.balance)
			}
			headers := 0
			for _, call := range proxy.Calls() {
				if call.Method == "eth_getBlockByNumber" {
					headers++
				}
			}
			if headers != want.headers {
				t.Fatalf("%d head reads from the node, want %d", headers, want.headers)
			}
		})
	}
}
