package watcher

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"math/big"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/rpc"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/forwend/forwend/apps/backend/internal/chaintest"
)

func node(t *testing.T, target string, hook func(method string) (result string)) *rpc.Client {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		var req struct {
			ID     json.RawMessage `json:"id"`
			Method string          `json:"method"`
		}
		w.Header().Set("Content-Type", "application/json")
		if json.Unmarshal(body, &req) == nil {
			if result := hook(req.Method); result != "" {
				_, _ = w.Write([]byte(`{"jsonrpc":"2.0","id":` + string(req.ID) + `,"result":` + result + `}`))
				return
			}
		}
		res, err := http.Post(target, "application/json", bytes.NewReader(body))
		if err != nil {
			t.Error(err)
			return
		}
		defer res.Body.Close()
		_, _ = io.Copy(w, res.Body)
	}))
	t.Cleanup(srv.Close)
	c, err := rpc.Dial(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(c.Close)
	return c
}

func laggingNode(t *testing.T, target string, lag *atomic.Bool) *rpc.Client {
	return node(t, target, func(method string) string {
		if method == "eth_getLogs" && lag.Load() {
			return "[]"
		}
		return ""
	})
}

func TestChainMovingDuringAScanLosesNothing(t *testing.T) {
	e := setup(t)
	var once atomic.Bool
	e.chain = NewChain(e.pool, chaintest.ChainID, node(t, e.anvil.URL, func(method string) string {
		if method == "eth_getLogs" && once.CompareAndSwap(false, true) {
			e.anvil.Transfer(e.token, receive, "5000000")
			e.anvil.Mine(2 * RescanDepth)
		}
		return ""
	}))
	e.anvil.Mine(1)
	for range 3 {
		e.scan(t)
		e.anvil.Mine(1)
	}
	if _, n := e.rows(t); n != 1 {
		t.Fatalf("%d rows, want the deposit made during the first scan", n)
	}
}

func TestLaggingLatestBlockLosesNothing(t *testing.T) {
	e := setup(t)
	e.anvil.Transfer(e.token, receive, "5000000")
	var head hexutil.Uint64
	if err := e.anvil.RPC.Call(&head, "eth_blockNumber"); err != nil {
		t.Fatal(err)
	}
	e.anvil.Mine(2 * RescanDepth)
	var once atomic.Bool
	e.chain = NewChain(e.pool, chaintest.ChainID, node(t, e.anvil.URL, func(method string) string {
		if method == "eth_blockNumber" && once.CompareAndSwap(false, true) {
			return `"` + (head - 1).String() + `"`
		}
		return ""
	}))
	for range 3 {
		e.scan(t)
		e.anvil.Mine(1)
	}
	if _, n := e.rows(t); n != 1 {
		t.Fatalf("%d rows, want the deposit after a lagging latest block", n)
	}
}

func TestLaggingNodeDoesNotLoseADeposit(t *testing.T) {
	e := setup(t)
	var lag atomic.Bool
	e.chain = NewChain(e.pool, chaintest.ChainID, laggingNode(t, e.anvil.URL, &lag))
	tx := e.anvil.Transfer(e.token, receive, "5000000")
	e.anvil.Mine(2)

	lag.Store(true)
	e.scan(t)
	lag.Store(false)
	e.scan(t)
	if got, n := e.rows(t); n != 1 || got[tx][0] != "confirmed" {
		t.Fatalf("after one empty answer: %v", got)
	}
}

func TestLaggingNodeDoesNotReorgADeposit(t *testing.T) {
	e := setup(t)
	var lag atomic.Bool
	e.chain = NewChain(e.pool, chaintest.ChainID, laggingNode(t, e.anvil.URL, &lag))
	tx := e.anvil.Transfer(e.token, receive, "5000000")
	e.scan(t)

	e.anvil.Mine(2)
	lag.Store(true)
	e.scan(t)
	if got, _ := e.rows(t); got[tx][0] != "detected" {
		t.Fatalf("after an empty answer: %v", got)
	}
	lag.Store(false)
	e.scan(t)
	if got, n := e.rows(t); n != 1 || got[tx][0] != "confirmed" {
		t.Fatalf("after a full answer: %v", got)
	}
}

func TestNodeBehindTheConfirmedHeadOnAnotherForkDoesNotHalt(t *testing.T) {
	e := setup(t)
	ctx := context.Background()
	e.anvil.Mine(4)
	e.scan(t)
	var recorded uint64
	var hash string
	if err := e.pool.QueryRow(ctx, "SELECT last_finalized_block, last_finalized_hash FROM chain_cursors").
		Scan(&recorded, &hash); err != nil {
		t.Fatal(err)
	}
	var behind json.RawMessage
	if err := e.anvil.RPC.Call(&behind, "eth_getBlockByNumber", hexutil.EncodeUint64(recorded-1), false); err != nil {
		t.Fatal(err)
	}
	other := json.RawMessage(`{"number":"` + hexutil.EncodeUint64(recorded) + `","hash":"0x` + strings.Repeat("ee", 32) +
		`","timestamp":"0x1"}`)
	watch, proxy := proxiedChain(t, e)
	watch.batchSize = 1 // single calls, which the proxy can answer one by one
	proxy.Stale(func(call chaintest.Call) json.RawMessage {
		var block string
		if call.Method != "eth_getBlockByNumber" || json.Unmarshal(call.Params[0], &block) != nil {
			return nil
		}
		switch block {
		case "finalized":
			return behind
		case hexutil.EncodeUint64(recorded):
			return other
		}
		return nil
	})
	if err := watch.Scan(ctx); err != nil {
		t.Fatalf("scan through a node behind the confirmed head: %v", err)
	}
	var halted bool
	var kept string
	if err := e.pool.QueryRow(ctx, "SELECT halted_at IS NOT NULL, last_finalized_hash FROM chain_cursors").
		Scan(&halted, &kept); err != nil || halted || kept != hash {
		t.Fatalf("halted %t, hash %s (%v); want %s kept and no halt", halted, kept, err, hash)
	}
}

func TestSplitAnswerAtTheConfirmedHeadHaltsOnlyWhenItRepeats(t *testing.T) {
	e := setup(t)
	ctx := context.Background()
	watch, proxy := proxiedChain(t, e)
	scan := func() error {
		watch.batchSize, watch.batchAccepted = 1, 0 // single calls, as a balancer splitting a batch over nodes sends them
		return watch.Scan(ctx)
	}
	e.anvil.Mine(4)
	if err := scan(); err != nil {
		t.Fatal(err)
	}
	cursor := func() (block uint64, hash string, halted bool) {
		t.Helper()
		if err := e.pool.QueryRow(ctx, "SELECT last_finalized_block, last_finalized_hash, halted_at IS NOT NULL FROM chain_cursors").
			Scan(&block, &hash, &halted); err != nil {
			t.Fatal(err)
		}
		return block, hash, halted
	}
	// Another node answers the header at the recorded height from another fork; the head comes from a node past it.
	split := func() {
		recorded, _, _ := cursor()
		other := json.RawMessage(`{"number":"` + hexutil.EncodeUint64(recorded) + `","hash":"0x` + strings.Repeat("ee", 32) +
			`","timestamp":"0x1"}`)
		proxy.Stale(func(call chaintest.Call) json.RawMessage {
			var block string
			if call.Method == "eth_getBlockByNumber" && json.Unmarshal(call.Params[0], &block) == nil &&
				block == hexutil.EncodeUint64(recorded) {
				return other
			}
			return nil
		})
	}
	tx := e.anvil.Transfer(e.token, receive, "5000000")
	e.anvil.Mine(2)
	split()
	block, hash, _ := cursor()
	for round := range HaltAfter - 1 {
		if err := scan(); err == nil || errors.Is(err, chain.ErrHalted) {
			t.Fatalf("round %d with a split answer: %v, want it refused, not halted", round+1, err)
		}
	}
	if b, h, halted := cursor(); halted || b != block || h != hash {
		t.Fatalf("cursor %d %s halted %t; want %d %s kept and no halt", b, h, halted, block, hash)
	}
	if got, n := e.rows(t); n != 0 {
		t.Fatalf("a refused round recorded %v", got)
	}

	proxy.Stale(nil)
	if err := scan(); err != nil {
		t.Fatalf("once every node agrees: %v", err)
	}
	if got, _ := e.rows(t); got[tx][0] != "confirmed" {
		t.Fatalf("once every node agrees: %v", got)
	}

	split()
	for round := range HaltAfter - 1 { // the agreeing round started the count again
		if err := scan(); err == nil || errors.Is(err, chain.ErrHalted) {
			t.Fatalf("round %d after an agreeing round: %v, want it refused, not halted", round+1, err)
		}
	}
	if err := scan(); !errors.Is(err, chain.ErrHalted) {
		t.Fatalf("round %d in a row: %v, want chain.ErrHalted", HaltAfter, err)
	}
	if _, _, halted := cursor(); !halted {
		t.Fatal("not halted after a mismatch in every round")
	}
}

func TestHaltForAHeadTheFastScanMovedPastHaltsNothing(t *testing.T) {
	e := setup(t)
	ctx := context.Background()
	stale := "0x" + strings.Repeat("ee", 32) // the head a recovery scan read before the fast scan moved the cursor
	e.chain.rollbacks = HaltAfter - 1
	err := e.chain.halts(ctx, &stale, rollback{attrs: []any{"height", 1}})
	var halted bool
	if qErr := e.pool.QueryRow(ctx, "SELECT halted_at IS NOT NULL FROM chain_cursors").Scan(&halted); qErr != nil {
		t.Fatal(qErr)
	}
	if err == nil || errors.Is(err, chain.ErrHalted) || halted {
		t.Fatalf("halt against an old head: %v, halted %t; want the scan refused and no halt", err, halted)
	}
}

func TestCopyOfADetectedDepositNotYetMarkedReorgedIsSkipped(t *testing.T) {
	e := setup(t)
	ctx := context.Background()
	watch, proxy := proxiedChain(t, e)
	tx := e.anvil.Transfer(e.token, receive, "5000000")
	var first struct{ BlockNumber hexutil.Uint64 }
	if err := e.anvil.RPC.Call(&first, "eth_getTransactionReceipt", tx); err != nil {
		t.Fatal(err)
	}
	raw := e.anvil.RawTx(tx)
	if err := watch.Scan(ctx); err != nil {
		t.Fatal(err)
	}
	e.anvil.Reorg(1)
	e.anvil.SendRaw(raw) // the same transaction at the same log index, one block higher
	// A node that has no header at the first block's height can't show that row reorged.
	proxy.Stale(func(call chaintest.Call) json.RawMessage {
		var block string
		if call.Method == "eth_getBlockByNumber" && json.Unmarshal(call.Params[0], &block) == nil &&
			block == hexutil.EncodeUint64(uint64(first.BlockNumber)) {
			return json.RawMessage("null")
		}
		return nil
	})
	watch.batchSize, watch.batchAccepted = 1, 0 // single calls, which the proxy answers one by one
	if err := watch.Scan(ctx); err != nil {
		t.Fatalf("scan with the copy: %v", err)
	}
	if got, n := e.rows(t); n != 1 || got[tx][0] != "detected" {
		t.Fatalf("after the copy: %v, want the first row only", got)
	}
	proxy.Stale(nil)
	if err := watch.Scan(ctx); err != nil {
		t.Fatal(err)
	}
	if got, n := e.rows(t); n != 2 || got[tx][0] != "reorged" || got[tx][1] != "detected" {
		t.Fatalf("once the node shows the first block replaced: %v", got)
	}
}

func TestReorgBackToTheFirstBlock(t *testing.T) {
	e := setup(t)
	ctx := context.Background()
	at := func(blockHash string) deposit {
		return deposit{invoiceID: "0x" + strings.Repeat("01", 32), token: e.token, txHash: "0x" + strings.Repeat("ab", 32),
			blockHash: blockHash, from: chaintest.Sender, to: receive, logIndex: 3, blockNumber: 100, blockTime: 1,
			amount: big.NewInt(5000000)}
	}
	a, b := at("0x"+strings.Repeat("aa", 32)), at("0x"+strings.Repeat("bb", 32))
	id := func(blockHash string) int64 {
		var id int64
		if err := e.pool.QueryRow(ctx, "SELECT id FROM chain_transfers WHERE block_hash = $1", blockHash).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	steps := []func() ([]int64, []deposit){
		func() ([]int64, []deposit) { return nil, []deposit{a} },
		func() ([]int64, []deposit) { return []int64{id(a.blockHash)}, []deposit{b} },
		func() ([]int64, []deposit) { return []int64{id(b.blockHash)}, []deposit{a} },
	}
	for i, step := range steps {
		reorged, deposits := step()
		if err := e.chain.record(ctx, reorged, deposits, nil, nil, nil, nil, header{Number: 50, Timestamp: 1}, header{Number: 200, Timestamp: 2}, nil); err != nil {
			t.Fatalf("step %d: %v", i, err)
		}
	}
	var statusA, statusB string
	err := e.pool.QueryRow(ctx, `SELECT (SELECT status FROM chain_transfers WHERE block_hash = $1),
		(SELECT status FROM chain_transfers WHERE block_hash = $2)`, a.blockHash, b.blockHash).Scan(&statusA, &statusB)
	if err != nil || statusA != "detected" || statusB != "reorged" {
		t.Fatalf("A %s, B %s, %v; want A detected, B reorged", statusA, statusB, err)
	}
}
