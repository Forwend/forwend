package ledger

import (
	"context"
	"testing"

	"github.com/ethereum/go-ethereum/ethclient"
	"github.com/forwend/forwend/apps/backend/internal/chaintest"
)

func TestBalanceRoundSharesOneRecordedHead(t *testing.T) {
	t.Parallel()
	e := newChainEnv(t)
	e.anvil.Mine(2)
	e.run(t) // the recorded head passes the token's mint
	proxy := e.anvil.Proxy()
	client, err := ethclient.Dial(proxy.URL)
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()
	read := BalanceSnapshot(e.pool, client)
	ctx := context.Background()
	var first uint64
	for range 10 {
		balance, block, err := read(ctx, chaintest.ChainID, e.token, chaintest.Sender)
		if err != nil || balance == nil || balance.Int64() != 1000000000 {
			t.Fatalf("balance %v (%v)", balance, err)
		}
		first = block
	}
	headers, balances := 0, 0
	for _, call := range proxy.Calls() {
		switch call.Method {
		case "eth_getBlockByNumber":
			headers++
		case "eth_call":
			balances++
		}
	}
	if headers != 0 || balances != 10 {
		t.Fatalf("10 balances used %d header reads and %d calls; want none and 10", headers, balances)
	}
	e.anvil.Mint(e.token, "1000000")
	e.anvil.Mine(2)
	if err := e.watch.Scan(ctx); err != nil {
		t.Fatal(err)
	}
	value, block, err := read(ctx, chaintest.ChainID, e.token, chaintest.Sender)
	if err != nil || value.Int64() != 1000000000 || block != first {
		t.Fatalf("snapshot moved: %v at %d (%v)", value, block, err)
	}
	value, block, err = BalanceSnapshot(e.pool, client)(ctx, chaintest.ChainID, e.token, chaintest.Sender)
	if err != nil || value.Int64() != 1001000000 || block <= first {
		t.Fatalf("new round did not advance: %v at %d (%v)", value, block, err)
	}
}
