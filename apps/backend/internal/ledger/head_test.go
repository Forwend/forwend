package ledger

import (
	"context"
	"errors"
	"testing"

	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/forwend/forwend/apps/backend/internal/chaintest"
	"github.com/forwend/forwend/apps/backend/internal/watcher"
)

func TestRollbackBelowTheConfirmedHeadHaltsTheChain(t *testing.T) {
	t.Parallel()
	e := newChainEnv(t)
	ctx := context.Background()
	id, receive := e.invoice(t, 1, 5000000, e.anvil.Now()+3600)
	raw := e.anvil.RawTx(e.anvil.Transfer(e.token, receive, "5000000"))
	e.anvil.Mine(2)
	e.run(t)
	paid := state{payment: Paid, refund: "none", receiver: 5000000, owed: 5000000}
	want(t, "deposit final", e.state(t, id), paid)
	cursor := func() (block int64, hash string, halted bool) {
		t.Helper()
		if err := e.pool.QueryRow(ctx, `SELECT last_finalized_block, coalesce(last_finalized_hash, ''),
			halted_at IS NOT NULL FROM chain_cursors`).Scan(&block, &hash, &halted); err != nil {
			t.Fatal(err)
		}
		return block, hash, halted
	}
	block, hash, _ := cursor()

	e.anvil.Reorg(3) // the deposit's block is the confirmed head
	for range watcher.HaltAfter - 1 {
		if err := e.watch.Scan(ctx); err == nil || errors.Is(err, chain.ErrHalted) {
			t.Fatalf("scan after the rollback: %v, want it refused until the rollback repeats", err)
		}
	}
	if err := e.watch.Scan(ctx); !errors.Is(err, chain.ErrHalted) {
		t.Fatalf("scan after the rollback: %v, want chain.ErrHalted", err)
	}
	if b, h, halted := cursor(); !halted || b != block || h != hash || hash == "" {
		t.Fatalf("cursor %d %q halted %t; want %d %q kept and halted", b, h, halted, block, hash)
	}
	if enabled, err := chain.Enabled(ctx, e.pool); err != nil || len(enabled) != 0 {
		t.Fatalf("enabled chains %v (%v), want the halted chain left out", enabled, err)
	}
	if err := e.service.Process(ctx, id); !errors.Is(err, chain.ErrHalted) {
		t.Fatalf("process on a halted chain: %v, want chain.ErrHalted", err)
	}
	want(t, "halted", e.state(t, id), paid)

	if _, err := e.pool.Exec(ctx, `UPDATE chain_cursors SET halted_at = NULL, last_finalized_hash = NULL,
		cleared_at = now()`); err != nil {
		t.Fatal(err)
	}
	e.anvil.SendRaw(raw)
	e.anvil.Mine(2)
	e.run(t)
	var transfers int
	if err := e.pool.QueryRow(ctx, "SELECT count(*) FROM chain_transfers").Scan(&transfers); err != nil || transfers != 1 {
		t.Fatalf("%d transfers (%v), want the deposit mined again recorded once", transfers, err)
	}
	want(t, "deposit mined again", e.state(t, id), paid)
}

func TestTransactionMinedAgainAtAnotherLogIndexIsNotBookedTwice(t *testing.T) {
	t.Parallel()
	e := newChainEnv(t)
	ctx := context.Background()
	id, receive := e.invoice(t, 1, 5000000, e.anvil.Now()+3600)
	other := e.anvil.RawTx(e.anvil.Transfer(e.token, "0x00000000000000000000000000000000000000bb", "1"))
	deposit := e.anvil.RawTx(e.anvil.Transfer(e.token, receive, "5000000"))
	e.anvil.Mine(2)
	e.run(t)
	paid := state{payment: Paid, refund: "none", receiver: 5000000, owed: 5000000}
	want(t, "deposit final", e.state(t, id), paid)
	call := func(method string, args ...any) {
		t.Helper()
		if err := e.anvil.RPC.Call(nil, method, args...); err != nil {
			t.Fatal(err)
		}
	}
	transfers := func() (n int) {
		t.Helper()
		if err := e.pool.QueryRow(ctx, "SELECT count(*) FROM chain_transfers").Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}

	// A shorter chain mines both transactions in one block, so the deposit's log index goes from 0 to 1. The node's
	// head is below the recorded one: only the transaction shows the rollback.
	call("anvil_rollback", 4)
	call("evm_setAutomine", false)
	call("eth_sendRawTransaction", other)
	call("eth_sendRawTransaction", deposit)
	call("evm_mine")
	call("evm_setAutomine", true)
	for range watcher.HaltAfter - 1 {
		if err := e.watch.Scan(ctx); err == nil || errors.Is(err, chain.ErrHalted) {
			t.Fatalf("scan with the deposit in another block: %v, want it refused until it repeats", err)
		}
	}
	if err := e.watch.Scan(ctx); !errors.Is(err, chain.ErrHalted) {
		t.Fatalf("scan with the deposit in another block: %v, want chain.ErrHalted", err)
	}
	if n := transfers(); n != 1 {
		t.Fatalf("%d transfers while halted, want the first one only", n)
	}

	// The runbook: the deposit is still mined, so its booking stays, and the operator clears the halt.
	if _, err := e.pool.Exec(ctx, `UPDATE chain_cursors SET halted_at = NULL, last_finalized_hash = NULL,
		cleared_at = now()`); err != nil {
		t.Fatal(err)
	}
	e.anvil.Mine(6)
	e.run(t)
	if n := transfers(); n != 1 {
		t.Fatalf("%d transfers after the halt is cleared, want the deposit mined again recorded once", n)
	}
	want(t, "deposit mined again", e.state(t, id), paid)
}

func TestNothingIsPaidAtAConfirmedHeadTheChainDropped(t *testing.T) {
	t.Parallel()
	e := newChainEnv(t)
	ctx := context.Background()
	id, receive := e.invoice(t, 1, 5000000, e.anvil.Now()+3600)
	raw := e.anvil.RawTx(e.anvil.Transfer(e.token, receive, "5000000"))
	e.anvil.Mine(2)
	if err := e.watch.Scan(ctx); err != nil {
		t.Fatal(err)
	}
	// The new blocks mine the deposit again at its height, so the chain's own finalized block holds the money.
	if err := e.anvil.RPC.Call(nil, "anvil_reorg", 3, []any{[]any{raw, 0}}); err != nil {
		t.Fatal(err)
	}
	if err := e.service.ProcessChain(ctx, chaintest.ChainID); err == nil {
		t.Fatal("a balance read at a dropped head gave an answer")
	}
	want(t, "head dropped", e.state(t, id), state{payment: Open, refund: "none"})
}
