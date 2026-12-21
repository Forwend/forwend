package watcher

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/rpc"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/forwend/forwend/apps/backend/internal/chaintest"
)

func (e env) confirmAt(t *testing.T, tag string) {
	t.Helper()
	if _, err := e.pool.Exec(context.Background(), "UPDATE chains SET confirm_tag = $1", tag); err != nil {
		t.Fatal(err)
	}
}

func (e env) rollBack(t *testing.T, depth int) {
	t.Helper()
	e.anvil.Reorg(depth)
	e.halt(t)
}

func (e env) halt(t *testing.T) {
	t.Helper()
	var err error
	for range HaltAfter {
		err = e.chain.Scan(context.Background())
	}
	if !errors.Is(err, chain.ErrHalted) {
		t.Fatalf("after a rollback: %v, want chain.ErrHalted", err)
	}
}

func (e env) clearHalt(t *testing.T) (halted bool) {
	t.Helper()
	if err := e.chain.ClearHalt(context.Background(), time.Millisecond); err != nil {
		t.Fatal(err)
	}
	if err := e.pool.QueryRow(context.Background(), "SELECT halted_at IS NOT NULL FROM chain_cursors").Scan(&halted); err != nil {
		t.Fatal(err)
	}
	return halted
}

func TestHaltThatDroppedNothingRecordedClearsOnceFinalized(t *testing.T) {
	e := setup(t)
	e.confirmAt(t, "safe")
	before := e.anvil.Transfer(e.token, receive, "2000000")
	e.anvil.Mine(200)
	e.scan(t)
	e.rollBack(t, 100)
	if !e.clearHalt(t) {
		t.Fatal("cleared before the finalized head passed the recorded one")
	}
	during := e.anvil.Transfer(e.token, receive, "3000000")
	e.anvil.Mine(100)
	if e.clearHalt(t) {
		t.Fatal("still halted, though no recorded row was dropped")
	}
	e.scan(t)
	if got, n := e.rows(t); n != 2 || got[before][0] != "confirmed" || got[during][0] != "confirmed" {
		t.Fatalf("rows %v, want the deposits before and during the halt confirmed once", got)
	}
}

func TestHaltThatDroppedAConfirmedDepositStays(t *testing.T) {
	e := setup(t)
	e.confirmAt(t, "safe")
	e.anvil.Mine(5)
	e.anvil.Transfer(e.token, receive, "5000000")
	e.anvil.Mine(2)
	e.scan(t)
	e.rollBack(t, 4)
	e.anvil.Mine(100)
	if !e.clearHalt(t) {
		t.Fatal("cleared a halt that dropped a confirmed deposit")
	}
}

func TestADroppedDepositBelowOneOfTheNewForkKeepsTheHalt(t *testing.T) {
	e := setup(t)
	e.confirmAt(t, "safe")
	e.anvil.Mine(50)
	var fork string
	if err := e.anvil.RPC.Call(&fork, "evm_snapshot"); err != nil {
		t.Fatal(err)
	}
	dropped := e.anvil.Transfer(e.token, receive, "5000000")
	e.anvil.Mine(45)
	e.scan(t)
	if err := e.anvil.RPC.Call(nil, "evm_revert", fork); err != nil {
		t.Fatal(err)
	}
	e.anvil.Mine(2)
	kept := e.anvil.Transfer(e.token, receive, "3000000")
	e.anvil.Mine(35)
	e.scan(t) // the new fork's safe head is still below the recorded one, so no rollback shows yet
	if got, _ := e.rows(t); len(got[kept]) == 0 || got[kept][0] != "confirmed" || got[dropped][0] != "confirmed" {
		t.Fatalf("rows %v, want both forks' deposits confirmed before the halt", got)
	}
	e.anvil.Mine(100)
	e.halt(t)
	if !e.clearHalt(t) {
		t.Fatal("a deposit of the new fork hid the dropped one, and the halt cleared")
	}
}

func TestHaltOfAChainThatConfirmsAtFinalizedStays(t *testing.T) {
	e := setup(t)
	e.anvil.Mine(100)
	e.scan(t)
	e.rollBack(t, 90)
	e.anvil.Mine(100)
	if !e.clearHalt(t) {
		t.Fatal("cleared a rollback of a finalized block")
	}
}

func TestAStaleAnswerNeverEndsAHaltThatDroppedADeposit(t *testing.T) {
	e := setup(t)
	ctx := context.Background()
	e.confirmAt(t, "safe")
	e.anvil.Mine(5)
	e.anvil.Transfer(e.token, receive, "5000000")
	e.anvil.Mine(2)
	e.scan(t)
	e.rollBack(t, 4)
	e.anvil.Mine(100)
	var block uint64
	var hash string
	if err := e.pool.QueryRow(ctx, "SELECT block_number, block_hash FROM chain_transfers").Scan(&block, &hash); err != nil {
		t.Fatal(err)
	}
	proxy := e.anvil.Proxy()
	client, err := rpc.Dial(proxy.URL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(client.Close)
	e.chain = NewChain(e.pool, chaintest.ChainID, client)
	// A balancer that splits every batch over its nodes.
	e.chain.batchSize, e.chain.batchAccepted = 1, -10*HaltAfter
	// All answers but the last come from a node still on the dropped fork.
	stale := HaltAfter - 1
	proxy.Stale(func(call chaintest.Call) json.RawMessage {
		var number string
		if call.Method != "eth_getBlockByNumber" || json.Unmarshal(call.Params[0], &number) != nil ||
			number != hexutil.EncodeUint64(block) || stale == 0 {
			return nil
		}
		stale--
		return json.RawMessage(`{"number":"` + number + `","hash":"` + hash + `","timestamp":"0x1"}`)
	})
	if !e.clearHalt(t) {
		t.Fatal("answers from a node on the dropped fork ended the halt")
	}
	if stale != 0 {
		t.Fatalf("%d stale answers never asked for", stale)
	}
}

func TestADepositMinedFarBelowTheRecordedHeadIsReadAfterTheHaltClears(t *testing.T) {
	e := setup(t)
	ctx := context.Background()
	e.confirmAt(t, "safe")
	const depth = RescanDepth + 1000
	var fork string
	if err := e.anvil.RPC.Call(&fork, "evm_snapshot"); err != nil {
		t.Fatal(err)
	}
	e.anvil.Mine(depth)
	e.scan(t)
	if err := e.anvil.RPC.Call(nil, "evm_revert", fork); err != nil {
		t.Fatal(err)
	}
	deposit := e.anvil.Transfer(e.token, receive, "5000000")
	e.anvil.Mine(depth + 100)
	e.halt(t)
	if e.clearHalt(t) {
		t.Fatal("still halted, though no recorded row was dropped")
	}
	e.scan(t)
	if err := e.chain.Recover(ctx); err != nil {
		t.Fatal(err)
	}
	if got, n := e.rows(t); n != 1 || got[deposit][0] != "confirmed" {
		t.Fatalf("rows %v, want the deposit %d blocks below the recorded head confirmed", got, depth)
	}
}
