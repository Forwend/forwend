package watcher

import (
	"encoding/json"
	"fmt"
	"math/big"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/rpc"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/forwend/forwend/apps/backend/internal/database"
	"github.com/forwend/forwend/apps/backend/internal/database/databasetest"
)

var (
	arcPayer    = common.HexToAddress("0x00000000000000000000000000000000000000a1")
	arcReceiver = common.HexToAddress("0x00000000000000000000000000000000000000b2")
)

func arcLog(from common.Address, emitter common.Address, tx byte, index uint, value *big.Int) types.Log {
	return types.Log{Address: emitter, Topics: []common.Hash{chain.TransferTopic, common.BytesToHash(from.Bytes()),
		common.BytesToHash(arcReceiver.Bytes())}, Data: common.LeftPadBytes(value.Bytes(), 32), BlockNumber: 7,
		TxHash: common.Hash{tx}, BlockHash: common.Hash{0xbb}, Index: index}
}

func micro(n int64) *big.Int { return new(big.Int).Mul(big.NewInt(n), arcScale) }

func credited(logs []types.Log) []string {
	var out []string
	for _, l := range logs {
		out = append(out, fmt.Sprintf("%s:%d:%s", l.Address.Hex()[:6], l.Index, new(big.Int).SetBytes(l.Data)))
	}
	return out
}

func TestArcUSDCIsCreditedOncePerMovement(t *testing.T) {
	toOther := arcLog(arcPayer, ArcEmitter, 1, 1, micro(1000000))
	toOther.Topics = []common.Hash{chain.TransferTopic, common.BytesToHash(arcPayer.Bytes()), common.BytesToHash(arcPayer.Bytes())}
	for name, c := range map[string]struct {
		logs []types.Log
		want []string
	}{
		"an ERC-20 transfer logs a system twin just before it": {
			[]types.Log{arcLog(arcPayer, ArcEmitter, 1, 1, micro(5000000)), arcLog(arcPayer, arcUSDC, 1, 2, big.NewInt(5000000))},
			[]string{"0x3600:2:5000000"}},
		"a native send logs only the system log": {
			[]types.Log{arcLog(arcPayer, ArcEmitter, 1, 0, micro(5000000))},
			[]string{"0x3600:0:5000000"}},
		"a native send floors to 6 decimals": {
			[]types.Log{arcLog(arcPayer, ArcEmitter, 1, 0, new(big.Int).Add(micro(5000000), big.NewInt(999999999999)))},
			[]string{"0x3600:0:5000000"}},
		"under one micro-USDC is no credit": {
			[]types.Log{arcLog(arcPayer, ArcEmitter, 1, 0, big.NewInt(999999999999))},
			nil},
		"a CCTP mint's twin comes two logs later": {
			[]types.Log{arcLog(common.Address{}, ArcEmitter, 1, 3, micro(2000000)), arcLog(common.Address{}, arcUSDC, 1, 5, big.NewInt(2000000))},
			[]string{"0x3600:5:2000000"}},
		"a native send and an equal ERC-20 transfer in one transaction both count": {
			[]types.Log{arcLog(arcPayer, ArcEmitter, 1, 0, micro(1000000)), arcLog(arcPayer, ArcEmitter, 1, 1, micro(1000000)),
				arcLog(arcPayer, arcUSDC, 1, 2, big.NewInt(1000000))},
			[]string{"0x3600:0:1000000", "0x3600:2:1000000"}},
		"a system log of another transaction is no twin": {
			[]types.Log{arcLog(arcPayer, ArcEmitter, 1, 1, micro(1000000)), arcLog(arcPayer, arcUSDC, 2, 2, big.NewInt(1000000))},
			[]string{"0x3600:1:1000000", "0x3600:2:1000000"}},
		"a system log of another sender is no twin": {
			[]types.Log{arcLog(arcPayer, ArcEmitter, 1, 0, micro(1000000)), arcLog(arcReceiver, ArcEmitter, 1, 1, micro(1000000)),
				arcLog(arcPayer, arcUSDC, 1, 2, big.NewInt(1000000))},
			[]string{"0x3600:1:1000000", "0x3600:2:1000000"}},
		"a system log to another receiver is no twin": {
			[]types.Log{toOther, arcLog(arcPayer, arcUSDC, 1, 2, big.NewInt(1000000))},
			[]string{"0x3600:1:1000000", "0x3600:2:1000000"}},
		"a system log of another amount is no twin": {
			[]types.Log{arcLog(arcPayer, ArcEmitter, 1, 1, micro(3000000)), arcLog(arcPayer, arcUSDC, 1, 2, big.NewInt(1000000))},
			[]string{"0x3600:1:3000000", "0x3600:2:1000000"}},
	} {
		t.Run(name, func(t *testing.T) {
			if got := credited(nativeSends(c.logs)); !slices.Equal(got, c.want) {
				t.Fatalf("credited %v, want %v", got, c.want)
			}
		})
	}
}

type arcNode struct {
	asked    []common.Address
	receipts int
}

func arcChain(t *testing.T, answer func(asked []common.Address) []types.Log, mined []types.Log) (*Chain, *arcNode) {
	t.Helper()
	node := &arcNode{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			ID     json.RawMessage
			Method string
			Params []json.RawMessage
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		var result any
		if req.Method == "eth_getTransactionReceipt" {
			node.receipts++
			var tx common.Hash
			_ = json.Unmarshal(req.Params[0], &tx)
			logs := []types.Log{}
			for _, l := range mined {
				if l.TxHash == tx {
					logs = append(logs, l)
				}
			}
			result = map[string]any{"blockHash": common.Hash{0xbb}, "logs": logs}
		} else {
			var q struct{ Address []common.Address }
			_ = json.Unmarshal(req.Params[0], &q)
			node.asked = q.Address
			result = answer(q.Address)
		}
		out, _ := json.Marshal(result)
		fmt.Fprintf(w, `{"jsonrpc":"2.0","id":%s,"result":%s}`, req.ID, out)
	}))
	t.Cleanup(server.Close)
	client, err := rpc.Dial(server.URL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(client.Close)
	pool, err := database.Open(t.Context(), databasetest.Migrated(t, database.Migrate))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return NewChain(pool, 5042002, client), node
}

func asked(logs []types.Log) func([]common.Address) []types.Log {
	return func(addresses []common.Address) []types.Log {
		out := []types.Log{}
		for _, l := range logs {
			if slices.Contains(addresses, l.Address) {
				out = append(out, l)
			}
		}
		return out
	}
}

func TestArcDepositScanReadsNativeSends(t *testing.T) {
	lookalike := common.HexToAddress("0x00000000000000000000000000000000000000c3")
	mined := []types.Log{
		arcLog(arcPayer, ArcEmitter, 1, 0, micro(4000000)),
		arcLog(arcPayer, ArcEmitter, 2, 0, micro(1000000)), arcLog(arcPayer, arcUSDC, 2, 1, big.NewInt(1000000)),
		arcLog(arcPayer, lookalike, 3, 0, big.NewInt(9000000)),
	}
	c, node := arcChain(t, func([]common.Address) []types.Log { return mined }, mined)
	logs, err := c.logs(t.Context(), 1, 10, map[common.Address]receiver{arcReceiver: {invoiceID: "0x01", token: hexutil.Encode(arcUSDC[:])}})
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Contains(node.asked, ArcEmitter) || !slices.Contains(node.asked, arcUSDC) {
		t.Fatalf("asked for logs of %v, want the token and the system emitter", node.asked)
	}
	if got := credited(logs); !slices.Equal(got, []string{"0x3600:0:4000000", "0x3600:1:1000000"}) {
		t.Fatalf("credited %v; want the native send and the ERC-20 transfer once each, never the look-alike", got)
	}
	logs, err = c.logs(t.Context(), 1, 10, map[common.Address]receiver{arcReceiver: {invoiceID: "0x01", token: hexutil.Encode(lookalike[:])}})
	if err != nil {
		t.Fatal(err)
	}
	if slices.Contains(node.asked, ArcEmitter) {
		t.Fatalf("asked for the system emitter's logs for an invoice in another token: %v", node.asked)
	}
	if got := credited(logs); !slices.Equal(got, []string{lookalike.Hex()[:6] + ":0:9000000"}) {
		t.Fatalf("credited %v; want only the invoice's own token", got)
	}
}

func TestArcTransferMissingItsTokenLogCountsOnce(t *testing.T) {
	system, token := arcLog(arcPayer, ArcEmitter, 1, 4, micro(5000000)), arcLog(arcPayer, arcUSDC, 1, 5, big.NewInt(5000000))
	c, node := arcChain(t, asked([]types.Log{system}), []types.Log{system, token})
	invoices := map[common.Address]receiver{arcReceiver: {invoiceID: "0x01", token: hexutil.Encode(arcUSDC[:])}}
	logs, err := c.logs(t.Context(), 1, 10, invoices)
	if err != nil {
		t.Fatal(err)
	}
	if got := credited(logs); !slices.Equal(got, []string{"0x3600:5:5000000"}) || node.receipts != 1 {
		t.Fatalf("credited %v after %d receipts; want the ERC-20 transfer at its token log, from one receipt", got,
			node.receipts)
	}
	logs, err = c.walletLogs(t.Context(), 1, 10, wallets{addresses: map[common.Address]bool{arcReceiver: true},
		tokens: map[common.Address]bool{arcUSDC: true}})
	if err != nil {
		t.Fatal(err)
	}
	if got := credited(logs); !slices.Equal(got, []string{"0x3600:5:5000000"}) {
		t.Fatalf("wallet scan recorded %v; want the ERC-20 transfer at its token log", got)
	}
}

func TestArcWalletScanReadsNativeSends(t *testing.T) {
	mined := []types.Log{
		arcLog(arcPayer, ArcEmitter, 1, 0, micro(4000000)),
		arcLog(arcPayer, ArcEmitter, 2, 0, micro(1000000)), arcLog(arcPayer, arcUSDC, 2, 1, big.NewInt(1000000)),
	}
	c, _ := arcChain(t, asked(mined), mined)
	logs, err := c.walletLogs(t.Context(), 1, 10, wallets{addresses: map[common.Address]bool{arcReceiver: true},
		tokens: map[common.Address]bool{arcUSDC: true}})
	if err != nil {
		t.Fatal(err)
	}
	if got := credited(logs); !slices.Equal(got, []string{"0x3600:0:4000000", "0x3600:1:1000000"}) {
		t.Fatalf("recorded %v; want the native send and the ERC-20 transfer once each", got)
	}
}

func TestReceiverEventsAreReadInPartsWhenEveryEndpointRefusesTheList(t *testing.T) {
	var asked []int
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			ID     json.RawMessage
			Method string
			Params []struct {
				Address []common.Address
				Topics  [][]common.Hash
			}
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		if req.Method == "eth_chainId" {
			fmt.Fprintf(w, `{"jsonrpc":"2.0","id":%s,"result":"0x4cef52"}`, req.ID)
			return
		}
		asked = append(asked, len(req.Params[0].Address))
		if len(req.Params[0].Address) == 0 {
			fmt.Fprintf(w, `{"jsonrpc":"2.0","error":{"code":-32701,"message":"Please specify an address in your request"},"id":%s}`, req.ID)
			return
		}
		if len(req.Params[0].Address) > 2 {
			w.WriteHeader(http.StatusForbidden)
			fmt.Fprintf(w, `{"jsonrpc":"2.0","error":{"code":-32602,"message":"A maximum of 2 addresses is allowed."},"id":%s}`, req.ID)
			return
		}
		var logs []types.Log
		for _, a := range req.Params[0].Address {
			l := arcLog(arcPayer, a, 1, 0, big.NewInt(1))
			l.Topics[0] = SettledTopic
			logs = append(logs, l)
		}
		out, _ := json.Marshal(logs)
		fmt.Fprintf(w, `{"jsonrpc":"2.0","id":%s,"result":%s}`, req.ID, out)
	}))
	t.Cleanup(server.Close)
	r, err := chain.NewRPCs(chain.Spec{ChainID: 5042002, AllowLoopback: true, Endpoints: []chain.Endpoint{{ID: "rpc-0",
		Provider: "provider-0", Role: chain.Primary, Tier: chain.Public, URL: server.URL, BudgetGroup: "budget-0"}}}, 1000, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(r.Close)
	receivers := map[common.Address]receiver{}
	for i := range 5 {
		receivers[common.BigToAddress(big.NewInt(int64(0xb0+i)))] = receiver{invoiceID: fmt.Sprintf("0x%02x", i), token: hexutil.Encode(arcUSDC[:])}
	}
	c := NewChain(nil, 5042002, r.Client)
	logs, err := c.outflowLogs(t.Context(), 1, 10, receivers)
	if err != nil || len(logs) != 5 {
		t.Fatalf("%d receiver events, %v; want all 5 read in parts (asked %v)", len(logs), err, asked)
	}
	if c.addressLimit != 2 {
		t.Fatalf("persisted addressLimit = %d, want 2", c.addressLimit)
	}
}

func TestOutflowAddressCapsRecoverAfterTTL(t *testing.T) {
	requireAddress := true
	maxAddresses := 2
	var asked []int
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			ID     json.RawMessage
			Method string
			Params []struct {
				Address []common.Address
				Topics  [][]common.Hash
			}
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		if req.Method == "eth_chainId" {
			fmt.Fprintf(w, `{"jsonrpc":"2.0","id":%s,"result":"0x4cef52"}`, req.ID)
			return
		}
		asked = append(asked, len(req.Params[0].Address))
		if requireAddress && len(req.Params[0].Address) == 0 {
			fmt.Fprintf(w, `{"jsonrpc":"2.0","error":{"code":-32701,"message":"Please specify an address in your request"},"id":%s}`, req.ID)
			return
		}
		if maxAddresses > 0 && len(req.Params[0].Address) > maxAddresses {
			w.WriteHeader(http.StatusForbidden)
			fmt.Fprintf(w, `{"jsonrpc":"2.0","error":{"code":-32602,"message":"A maximum of 2 addresses is allowed."},"id":%s}`, req.ID)
			return
		}
		fmt.Fprintf(w, `{"jsonrpc":"2.0","id":%s,"result":[]}`, req.ID)
	}))
	t.Cleanup(server.Close)
	r, err := chain.NewRPCs(chain.Spec{ChainID: 5042002, AllowLoopback: true, Endpoints: []chain.Endpoint{{ID: "rpc-0",
		Provider: "provider-0", Role: chain.Primary, Tier: chain.Public, URL: server.URL, BudgetGroup: "budget-0"}}}, 1000, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(r.Close)
	receivers := map[common.Address]receiver{}
	for i := range 5 {
		receivers[common.BigToAddress(big.NewInt(int64(0xb0+i)))] = receiver{invoiceID: fmt.Sprintf("0x%02x", i), token: hexutil.Encode(arcUSDC[:])}
	}
	c := NewChain(nil, 5042002, r.Client)
	if _, err := c.outflowLogs(t.Context(), 1, 10, receivers); err != nil {
		t.Fatal(err)
	}
	if !c.addressRequired || c.addressLimit != 2 {
		t.Fatalf("after restricted scan: addressRequired=%v addressLimit=%d, want true and 2", c.addressRequired, c.addressLimit)
	}

	// Expire addressLimit TTL while addressless is still required: cap resets and all 5 addresses go in one call.
	maxAddresses = 0
	c.addressLimitAt = time.Now().Add(-addressCapTTL)
	asked = nil
	if _, err := c.outflowLogs(t.Context(), 1, 10, receivers); err != nil {
		t.Fatal(err)
	}
	if c.addressLimit != 0 || !slices.Equal(asked, []int{5}) {
		t.Fatalf("after addressLimit TTL: addressLimit=%d asked=%v, want 0 and [5]", c.addressLimit, asked)
	}

	// Expire addressRequired TTL once the primary heals: addressless query succeeds in one call.
	requireAddress = false
	c.addressRequiredAt = time.Now().Add(-addressCapTTL)
	asked = nil
	if _, err := c.outflowLogs(t.Context(), 1, 10, receivers); err != nil {
		t.Fatal(err)
	}
	if c.addressRequired || !slices.Equal(asked, []int{0}) {
		t.Fatalf("after addressRequired TTL: addressRequired=%v asked=%v, want false and [0]", c.addressRequired, asked)
	}
}

func TestReceiverEventsUseAddresslessThenInvoiceIdTopics(t *testing.T) {
	receivers := map[common.Address]receiver{}
	var allLogs []types.Log
	for i := range 5 {
		addr := common.BigToAddress(big.NewInt(int64(0xb0 + i)))
		id := fmt.Sprintf("0x%064x", i+1)
		receivers[addr] = receiver{invoiceID: id, token: hexutil.Encode(arcUSDC[:])}
		l := arcLog(arcPayer, addr, byte(i+1), uint(i), big.NewInt(1))
		l.Topics[0] = SettledTopic
		l.Topics[1] = common.HexToHash(id)
		allLogs = append(allLogs, l)
	}
	spoof := arcLog(arcPayer, common.HexToAddress("0xdead"), 9, 9, big.NewInt(1))
	spoof.Topics[0] = SettledTopic
	spoof.Topics[1] = common.HexToHash(fmt.Sprintf("0x%064x", 1))

	for _, tooLargeOnBroad := range []bool{false, true} {
		var calls int
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			var req struct {
				ID     json.RawMessage
				Method string
				Params []struct {
					Address []common.Address
					Topics  [][]common.Hash
				}
			}
			_ = json.NewDecoder(r.Body).Decode(&req)
			if req.Method == "eth_chainId" {
				fmt.Fprintf(w, `{"jsonrpc":"2.0","id":%s,"result":"0x4cef52"}`, req.ID)
				return
			}
			calls++
			q := req.Params[0]
			if len(q.Address) != 0 {
				t.Errorf("unexpected address filter %v", q.Address)
			}
			if tooLargeOnBroad && len(q.Topics) < 2 {
				fmt.Fprintf(w, `{"jsonrpc":"2.0","error":{"code":-32005,"message":"query returned more than 10000 results"},"id":%s}`, req.ID)
				return
			}
			var matching []types.Log
			for _, l := range append(slices.Clone(allLogs), spoof) {
				if len(q.Topics) < 2 || slices.Contains(q.Topics[1], l.Topics[1]) {
					matching = append(matching, l)
				}
			}
			out, _ := json.Marshal(matching)
			fmt.Fprintf(w, `{"jsonrpc":"2.0","id":%s,"result":%s}`, req.ID, out)
		}))
		t.Cleanup(server.Close)
		cl, err := rpc.Dial(server.URL)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(cl.Close)
		logs, err := NewChain(nil, 5042002, cl).outflowLogs(t.Context(), 1, 10, receivers)
		wantCalls := 1
		if tooLargeOnBroad {
			wantCalls = 2
		}
		if err != nil || len(logs) != 5 || calls != wantCalls {
			t.Fatalf("tooLargeOnBroad=%v: got %d logs in %d calls (%v), want 5 logs in %d calls",
				tooLargeOnBroad, len(logs), calls, err, wantCalls)
		}
	}
}
