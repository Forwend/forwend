package watcher

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"testing"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/forwend/forwend/apps/backend/internal/chaintest"
)

func TestBatchHeadIsTheHighestBlockWith12EthereumConfirmations(t *testing.T) {
	failed := errors.New("refused")
	// Each block's hash is its number, so a probe looks up its block's answer by index.
	blocks := func(n int) []header {
		out := make([]header, n)
		for i := range out {
			out[i] = header{Number: hexutil.Uint64(101 + i), Hash: common.BigToHash(big.NewInt(int64(101 + i)))}
		}
		return out
	}
	for _, c := range []struct {
		name    string
		answers []any // confirmations, or an error, for blocks 101, 102, ...
		want    uint64
		err     error
	}{
		{"none above safe", nil, 0, nil},
		{"the last with 12", []any{40, 25, 12, 11, 0}, 103, nil},
		{"all confirmed", []any{30, 20, 15}, 103, nil},
		{"none confirmed", []any{11, 5}, 0, nil},
		{"a failed answer", []any{30, failed, 0}, 0, failed},
	} {
		t.Run(c.name, func(t *testing.T) {
			calls := 0
			got, ok, err := highestConfirmed(blocks(len(c.answers)), func(hash common.Hash) (uint64, error) {
				calls++
				switch a := c.answers[hash.Big().Int64()-101].(type) {
				case error:
					return 0, a
				default:
					return uint64(a.(int)), nil
				}
			})
			if !errors.Is(err, c.err) || ok != (c.want > 0) || ok && uint64(got.Number) != c.want {
				t.Fatalf("got %d (%t, %v), want %d (%v)", got.Number, ok, err, c.want, c.err)
			}
			if len(c.answers) == 0 && calls != 0 {
				t.Fatalf("%d calls with nothing above safe", calls)
			}
		})
	}
	// The worker's RPC budget counts on these: one call for 1 judged block, 3 for 7, 6 for 63.
	for n, most := range map[int]int{1: 1, 7: 3, 63: 6} {
		for confirmed := 0; confirmed <= n; confirmed++ {
			calls := 0
			got, ok, err := highestConfirmed(blocks(n), func(hash common.Hash) (uint64, error) {
				calls++
				if hash.Big().Int64() <= int64(100+confirmed) {
					return 12, nil
				}
				return 11, nil
			})
			if err != nil || ok != (confirmed > 0) || ok && uint64(got.Number) != uint64(100+confirmed) || calls > most {
				t.Fatalf("%d of %d confirmed: got %d (%t, %v) in %d calls, want at most %d", confirmed, n, got.Number,
					ok, err, calls, most)
			}
		}
	}
}

// nodeInterfaceStub answers getL1Confirmations(hash) with its storage slot hash: 0 for a hash nobody set.
const nodeInterfaceStub = "0x6004355460005260206000f3"

func (e env) arbitrum(t *testing.T, code string) {
	t.Helper()
	if _, err := e.pool.Exec(context.Background(), "UPDATE chains SET confirm_tag = 'arbitrum_batch'"); err != nil {
		t.Fatal(err)
	}
	if code != "" {
		if err := e.anvil.RPC.Call(nil, "anvil_setCode", nodeInterface.Hex(), code); err != nil {
			t.Fatal(err)
		}
	}
}

func (e env) confirmations(t *testing.T, block common.Hash, n int64) {
	t.Helper()
	if err := e.anvil.RPC.Call(nil, "anvil_setStorageAt", nodeInterface.Hex(), block.Hex(),
		common.BigToHash(big.NewInt(n)).Hex()); err != nil {
		t.Fatal(err)
	}
}

func (e env) block(t *testing.T, tx string) header {
	t.Helper()
	var r struct {
		BlockNumber hexutil.Uint64
		BlockHash   common.Hash
	}
	if err := e.anvil.RPC.Call(&r, "eth_getTransactionReceipt", tx); err != nil {
		t.Fatal(err)
	}
	return header{Number: r.BlockNumber, Hash: r.BlockHash}
}

func (e env) head(t *testing.T) (uint64, string) {
	t.Helper()
	var n uint64
	var hash string
	if err := e.pool.QueryRow(context.Background(), "SELECT last_finalized_block, last_finalized_hash FROM chain_cursors").
		Scan(&n, &hash); err != nil {
		t.Fatal(err)
	}
	return n, hash
}

// Anvil: safe = latest - 1, so the deposit's block stays above safe while nothing is mined.
func TestArbitrumDepositConfirmsOnceItsBatchHas12EthereumConfirmations(t *testing.T) {
	e := setup(t)
	e.arbitrum(t, nodeInterfaceStub)
	tx := e.anvil.Transfer(e.token, receive, "5000000")
	b := e.block(t, tx)
	for _, c := range []struct {
		confirmations int64
		want          string
	}{{0, "detected"}, {11, "detected"}, {12, "confirmed"}} {
		e.confirmations(t, b.Hash, c.confirmations)
		e.scan(t)
		if got, _ := e.rows(t); got[tx][0] != c.want {
			t.Fatalf("with %d Ethereum confirmations: %v, want %s", c.confirmations, got, c.want)
		}
	}
	if n, hash := e.head(t); n != uint64(b.Number) || hash != hexutil.Encode(b.Hash[:]) {
		t.Fatalf("recorded head %d %s, want the deposit's block %d %s above safe", n, hash, b.Number, b.Hash)
	}
	e.scan(t) // the next round checks that head again, above the node's safe
}

func TestArbitrumFailedConfirmationCallConfirmsAtSafe(t *testing.T) {
	for _, c := range []struct {
		name, code string
		refused    bool
	}{
		{"reverts", "0x60006000fd", false},
		{"no NodeInterface: an empty answer", "", false},
		{"refused", nodeInterfaceStub, true},
	} {
		t.Run(c.name, func(t *testing.T) {
			e := setup(t)
			e.arbitrum(t, c.code)
			watch, proxy := proxiedChain(t, e)
			if c.refused {
				proxy.Fail(func(call chaintest.Call) chaintest.Fault {
					if call.Method == "eth_call" {
						return chaintest.RateLimited
					}
					return chaintest.Forward
				})
			}
			tx := e.anvil.Transfer(e.token, receive, "5000000")
			b := e.block(t, tx)
			e.confirmations(t, b.Hash, 12)
			if err := watch.Scan(context.Background()); err != nil {
				t.Fatal(err)
			}
			if got, _ := e.rows(t); got[tx][0] != "detected" {
				t.Fatalf("above safe: %v", got)
			}
			if n, _ := e.head(t); n != uint64(b.Number)-1 {
				t.Fatalf("recorded head %d, want safe %d", n, b.Number-1)
			}
			e.anvil.Mine(1)
			if err := watch.Scan(context.Background()); err != nil {
				t.Fatal(err)
			}
			if got, _ := e.rows(t); got[tx][0] != "confirmed" {
				t.Fatalf("at safe: %v", got)
			}
		})
	}
}

// USDC has 6 decimals; Anvil: finalized = latest - 2.
func TestArbitrumOptionOf10000USDStillWaitsForFinalized(t *testing.T) {
	e := setup(t)
	ctx := context.Background()
	const large, id = "0x00000000000000000000000000000000000000cc", "0x0202020202020202020202020202020202020202020202020202020202020202"
	if _, err := e.pool.Exec(ctx, `INSERT INTO invoices (id, profile_id, chain_id, chain_family, token_contract, amount,
		    expires_at, settle_deadline, recipient_address, receive_method, factory_address, receive_address,
		    idempotency_key, request_hash)
		SELECT $1, profile_id, chain_id, chain_family, token_contract, 10000000000, expires_at, settle_deadline,
		    recipient_address, receive_method, factory_address, $2, 'key-2', request_hash FROM invoices`,
		id, large); err != nil {
		t.Fatal(err)
	}
	e.arbitrum(t, nodeInterfaceStub)
	e.anvil.Mint(e.token, "10000000000")
	tx := e.anvil.Transfer(e.token, large, "10000000000")
	b := e.block(t, tx)
	e.confirmations(t, b.Hash, 12)
	e.scan(t)
	if got, _ := e.rows(t); got[tx][0] != "detected" {
		t.Fatalf("with 12 Ethereum confirmations: %v, want it waiting for finalized", got)
	}
	if n, _ := e.head(t); n != uint64(b.Number) {
		t.Fatalf("recorded head %d, want the deposit's block %d", n, b.Number)
	}
	e.anvil.Mine(2)
	e.scan(t)
	if got, _ := e.rows(t); got[tx][0] != "confirmed" {
		t.Fatalf("at finalized: %v", got)
	}
}

// The recorded head stays above the node's safe until safe passes it; a scan that judges nothing still checks it.
func TestArbitrumRecordedHeadAboveSafeIsCheckedForARollback(t *testing.T) {
	e := setup(t)
	ctx := context.Background()
	e.arbitrum(t, nodeInterfaceStub)
	tx := e.anvil.Transfer(e.token, receive, "5000000")
	b := e.block(t, tx)
	e.confirmations(t, b.Hash, 12)
	e.scan(t)
	if n, _ := e.head(t); n != uint64(b.Number) {
		t.Fatalf("recorded head %d, want %d", n, b.Number)
	}
	other := common.HexToHash("0x" + strings.Repeat("ee", 32))
	watch, proxy := proxiedChain(t, e)
	proxy.Stale(func(call chaintest.Call) json.RawMessage {
		var block string
		switch {
		case call.Method == "eth_getLogs":
			return json.RawMessage("[]") // so the scan judges no block
		case call.Method == "eth_getBlockByNumber" && json.Unmarshal(call.Params[0], &block) == nil &&
			block == hexutil.EncodeUint64(uint64(b.Number)):
			return json.RawMessage(fmt.Sprintf(`{"number":"%s","hash":"%s","timestamp":"0x1"}`, b.Number, other.Hex()))
		}
		return nil
	})
	scan := func() error {
		watch.batchSize, watch.batchAccepted = 1, 0 // single calls, which the proxy answers one by one
		return watch.Scan(ctx)
	}
	// A node whose batch for the other block has no confirmations is behind there: it halts nothing.
	if err := scan(); err != nil {
		t.Fatalf("scan through a node not past the recorded head: %v", err)
	}
	e.confirmations(t, other, 12)
	if err := scan(); err == nil || errors.Is(err, chain.ErrHalted) {
		t.Fatalf("scan through a node past the recorded head with another block there: %v, want it refused", err)
	}
}
