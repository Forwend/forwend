package balance

import (
	"context"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/forwend/forwend/apps/backend/internal/chaintest"
)

const sink = "0x2222222222222222222222222222222222222222"

func TestReadsAreSharedUntilTheFinalizedBlockMoves(t *testing.T) {
	anvil := chaintest.Start(t)
	token := anvil.DeployToken()
	anvil.Mint(token, "1000000000")
	anvil.Transfer(token, holder, "2500000")
	anvil.Mine(2)
	proxy := anvil.Proxy()
	c := NewChainReader(map[uint64]chain.Spec{
		chaintest.ChainID: {ChainID: chaintest.ChainID, AllowLoopback: true, ConfirmTag: "finalized", Endpoints: []chain.Endpoint{{ID: "rpc-0", Provider: "provider-0", Role: chain.Primary, Tier: chain.Public, Priority: 0, URL: proxy.URL, BudgetGroup: "budget-0"}, {ID: "rpc-1", Provider: "provider-1", Role: chain.Confirmation, Tier: chain.Public, Priority: 1, URL: strings.Replace(proxy.URL, "127.0.0.1", "localhost", 1), BudgetGroup: "budget-1"}}},
	}, 1000, nil)
	defer c.Close()
	reads := func() (headers, balances int) {
		for _, call := range proxy.Calls() {
			switch call.Method {
			case "eth_getBlockByNumber":
				headers++
			case "eth_call":
				balances++
			}
		}
		return headers, balances
	}
	ctx := context.Background()
	read := func(holder string) (string, uint64) {
		t.Helper()
		balance, block, err := c.Read(ctx, chaintest.ChainID, token, holder)
		if err != nil {
			t.Fatal(err)
		}
		return balance.String(), block
	}

	type answer struct {
		balance string
		block   uint64
	}
	answers := make(chan answer, 20)
	var wg sync.WaitGroup
	for range 20 {
		wg.Go(func() {
			balance, block := read(holder)
			answers <- answer{balance, block}
		})
	}
	wg.Wait()
	close(answers)
	first := <-answers
	for a := range answers {
		if a != first {
			t.Fatalf("answers differ: %+v and %+v", first, a)
		}
	}
	if first.balance != "2500000" {
		t.Fatalf("balance %s, want 2500000", first.balance)
	}
	if h, b := reads(); h != 1 || b != 1 {
		t.Fatalf("20 requests made %d finalized block reads and %d balanceOf calls, want 1 and 1", h, b)
	}
	read(sink)
	if h, b := reads(); h != 1 || b != 2 {
		t.Fatalf("another wallet: %d block reads and %d balanceOf calls in all, want the block shared (1) and 2", h, b)
	}

	anvil.Transfer(token, holder, "1")
	anvil.Mine(2)
	time.Sleep(headTTL)
	balance, block := read(holder)
	if block <= first.block || balance != "2500001" {
		t.Fatalf("after the finalized block moved: %s at %d, want 2500001 after block %d", balance, block, first.block)
	}
	if h, b := reads(); h != 2 || b != 3 {
		t.Fatalf("after the finalized block moved: %d block reads and %d balanceOf calls in all, want 2 and 3", h, b)
	}
}

func TestFailedReadIsNotKept(t *testing.T) {
	m, ctx, calls := newHeadCache(), context.Background(), 0
	want := chain.Block{Number: 42}
	read := func(context.Context) (chain.Block, error) {
		if calls++; calls == 1 {
			return chain.Block{}, errors.New("rpc down")
		}
		return want, nil
	}
	if _, err := m.get(ctx, 1, time.Minute, read); err == nil {
		t.Fatal("the failed read gave a value")
	}
	if v, err := m.get(ctx, 1, time.Minute, read); err != nil || v != want || calls != 2 {
		t.Fatalf("after a failure: %+v, %v after %d reads; want 42 from a second read", v, err, calls)
	}
	if v, err := m.get(ctx, 1, time.Minute, read); err != nil || v != want || calls != 2 {
		t.Fatalf("kept value: %+v, %v after %d reads; want 42 without a third read", v, err, calls)
	}
}

func TestReadOutlivesTheRequestThatStartedIt(t *testing.T) {
	m := newHeadCache()
	want := chain.Block{Number: 7}
	release, reads := make(chan struct{}), atomic.Int32{}
	read := func(ctx context.Context) (chain.Block, error) {
		reads.Add(1)
		select {
		case <-release:
			return want, nil
		case <-ctx.Done():
			return chain.Block{}, ctx.Err()
		}
	}
	leaving, leave := context.WithCancel(context.Background())
	left := make(chan error, 1)
	go func() { _, err := m.get(leaving, 1, time.Minute, read); left <- err }()
	for reads.Load() == 0 {
		time.Sleep(time.Millisecond)
	}
	waiting := make(chan chain.Block, 1)
	go func() { v, _ := m.get(context.Background(), 1, time.Minute, read); waiting <- v }()
	leave()
	if err := <-left; !errors.Is(err, context.Canceled) {
		t.Fatalf("the request that left: %v, want context.Canceled", err)
	}
	close(release)
	if v := <-waiting; v != want || reads.Load() != 1 {
		t.Fatalf("the request still waiting got %+v after %d reads, want 7 from the one read", v, reads.Load())
	}
}

func TestBlockCacheDropsOldGenerationsAndFailedReads(t *testing.T) {
	bc := newBlockCache(2)
	b1 := chain.Block{Number: 10, Hash: common.HexToHash("0x1")}
	b2 := chain.Block{Number: 11, Hash: common.HexToHash("0x2")}
	b3 := chain.Block{Number: 12, Hash: common.HexToHash("0x3")}
	reorg := chain.Block{Number: 12, Hash: common.HexToHash("0x3b")}

	// Hard cap per generation bounds entries without failing reads.
	for i := range 4 {
		k := balanceKey{token: fmt.Sprintf("0x%d", i), holder: holder}
		e, gen, owner := bc.lookupOrCreate(1, b1, k)
		if !owner {
			t.Fatalf("key %d should miss", i)
		}
		bc.finish([]balanceJob{{key: k, entry: e, gen: gen}}, []chain.BalanceResult{{Amount: big.NewInt(int64(i))}}, nil)
	}
	if got := len(bc.chains[1].curr.entries); got != 2 {
		t.Fatalf("generation kept %d entries, want capped at 2", got)
	}

	// Failed reads are evicted immediately, and advancing heads keeps only curr and prev.
	k := balanceKey{token: usdc, holder: holder}
	e, gen, _ := bc.lookupOrCreate(1, b2, k)
	bc.finish([]balanceJob{{key: k, entry: e, gen: gen}}, []chain.BalanceResult{{Err: errors.New("rpc down")}}, nil)
	if len(bc.chains[1].curr.entries) != 0 {
		t.Fatal("failed balance read stayed cached")
	}
	for _, blk := range []chain.Block{b2, b3, reorg} {
		e, gen, owner := bc.lookupOrCreate(1, blk, k)
		if !owner {
			t.Fatalf("block %s should miss", blk.Hash)
		}
		bc.finish([]balanceJob{{key: k, entry: e, gen: gen}}, []chain.BalanceResult{{Amount: big.NewInt(int64(blk.Number))}}, nil)
	}
	if bc.chains[1].curr.hash != reorg.Hash || bc.chains[1].prev.hash != b3.Hash {
		t.Fatalf("generations: curr=%s prev=%s; want %s and %s", bc.chains[1].curr.hash, bc.chains[1].prev.hash, reorg.Hash, b3.Hash)
	}
	if _, _, owner := bc.lookupOrCreate(1, b3, k); owner {
		t.Fatal("previous generation missed")
	}
	if _, g, owner := bc.lookupOrCreate(1, b1, k); !owner || g != nil || bc.chains[1].curr.hash != reorg.Hash {
		t.Fatal("stale block rotated current generation")
	}
}
