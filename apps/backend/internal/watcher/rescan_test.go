package watcher

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/forwend/forwend/apps/backend/internal/chaintest"
)

func TestRequestedRescanKeepsItsStartAndDefersFailedReads(t *testing.T) {
	e := setup(t)
	id := "0x" + strings.Repeat("01", 32)
	e.anvil.Mine(20)
	if _, err := e.pool.Exec(t.Context(), "INSERT INTO invoice_rechecks (invoice_id,rescan_requested_at) VALUES ($1,now())", id); err != nil {
		t.Fatal(err)
	}
	watch, proxy := proxiedChain(t, e)
	proxy.Fail(func(call chaintest.Call) chaintest.Fault {
		if call.Method == "eth_getLogs" {
			return chaintest.HTTP503
		}
		return chaintest.Forward
	})
	if err := watch.Rescans(t.Context()); err == nil {
		t.Fatal("failed logs accepted")
	}
	var start *uint64
	var deferred bool
	if err := e.pool.QueryRow(t.Context(), "SELECT rescan_from_block,rescan_retry_at>now() FROM invoice_rechecks WHERE invoice_id=$1", id).Scan(&start, &deferred); err != nil || start == nil || !deferred {
		t.Fatalf("start=%v deferred=%v err=%v", start, deferred, err)
	}
	before := len(proxy.Calls())
	if err := watch.Rescans(t.Context()); err != nil {
		t.Fatal(err)
	}
	if len(proxy.Calls()) != before {
		t.Fatal("rescan ignored retry wait")
	}
	proxy.Fail(nil)
	if _, err := e.pool.Exec(t.Context(), "UPDATE invoice_rechecks SET rescan_retry_at=NULL WHERE invoice_id=$1", id); err != nil {
		t.Fatal(err)
	}
	if err := watch.Rescans(t.Context()); err != nil {
		t.Fatal(err)
	}
	var finished bool
	if err := e.pool.QueryRow(t.Context(), "SELECT rescan_requested_at IS NULL AND rescanned_at IS NOT NULL FROM invoice_rechecks WHERE invoice_id=$1", id).Scan(&finished); err != nil || !finished {
		t.Fatalf("rescan unfinished: %v", err)
	}
}

func TestRescanMovesPastHistoryNoRPCKeeps(t *testing.T) {
	e := setup(t)
	id := "0x" + strings.Repeat("01", 32)
	e.anvil.Mine(200)
	watch, proxy := proxiedChain(t, e)
	if err := watch.ScanNew(t.Context()); err != nil {
		t.Fatal(err)
	}
	if _, err := e.pool.Exec(t.Context(), `INSERT INTO invoice_rechecks (invoice_id, rescan_requested_at, rescan_from_block)
		VALUES ($1, now(), 1)`, id); err != nil {
		t.Fatal(err)
	}
	proxy.Fail(prunedBelow(50))
	if err := watch.Rescans(t.Context()); err != nil {
		t.Fatalf("rescan over pruned history: %v", err)
	}
	var from *uint64
	if err := e.pool.QueryRow(t.Context(), "SELECT rescan_from_block FROM invoice_rechecks WHERE invoice_id = $1", id).Scan(&from); err != nil ||
		from == nil || *from != 50 {
		t.Fatalf("rescan continues from %v (%v), want 50, the oldest block kept", from, err)
	}
}

func TestBlockAtHandlesPrunedBlocks(t *testing.T) {
	e := setup(t)
	// Mine past one gallop stride (256) so blockAt's first probe overshoots into pruned history (< 100).
	e.anvil.Mine(320)
	watch, proxy := proxiedChain(t, e)
	if err := watch.ScanNew(t.Context()); err != nil {
		t.Fatal(err)
	}
	var cursor uint64
	if err := e.pool.QueryRow(t.Context(), "SELECT last_scanned_block FROM chain_cursors WHERE chain_id = $1", watch.chainID).Scan(&cursor); err != nil {
		t.Fatal(err)
	}
	if cursor <= 260 {
		t.Fatalf("cursor = %d, want > 260", cursor)
	}
	// Read block 180's and block 100's timestamps before enabling pruning.
	_, hdrs, err := watch.headers(t.Context(), nil, []uint64{100, 180})
	if err != nil {
		t.Fatal(err)
	}
	keptTime := uint64(hdrs[180].Timestamp)
	olderThanPruned := uint64(hdrs[100].Timestamp) - 1000

	pruneHeadersBelow := func(first uint64) func(chaintest.Call) chaintest.Fault {
		return func(call chaintest.Call) chaintest.Fault {
			if call.Method == "eth_getBlockByNumber" && len(call.Params) > 0 {
				var n hexutil.Uint64
				if json.Unmarshal(call.Params[0], &n) == nil && uint64(n) < first {
					return chaintest.Pruned
				}
			}
			var filter struct{ FromBlock hexutil.Uint64 }
			if call.Method == "eth_getLogs" && len(call.Params) > 0 && json.Unmarshal(call.Params[0], &filter) == nil && uint64(filter.FromBlock) < first {
				return chaintest.Pruned
			}
			return chaintest.Forward
		}
	}

	// 1. Gallop overshoots into pruned history (< 100), while the invoice's creation block (180) is kept.
	proxy.Fail(pruneHeadersBelow(100))
	got, err := watch.blockAt(t.Context(), keptTime)
	if err != nil {
		t.Fatalf("blockAt with pruned gallop overshoot: %v", err)
	}
	if got < 100 || got > 180 {
		t.Fatalf("blockAt(keptTime) = %d, want in [100, 180]", got)
	}
	_, gotHdrs, err := watch.headers(t.Context(), nil, []uint64{got})
	if err != nil || uint64(gotHdrs[got].Timestamp) < keptTime {
		t.Fatalf("block %d header=%v err=%v; want timestamp >= %d", got, gotHdrs[got], err, keptTime)
	}

	// 2. Invoice is older than all kept blocks (< 100): blockAt converges to the oldest kept block (100).
	oldest, err := watch.blockAt(t.Context(), olderThanPruned)
	if err != nil || oldest != 100 {
		t.Fatalf("blockAt(olderThanPruned) = %d (%v), want 100", oldest, err)
	}

	// 3. Same convergence when pruned headers return JSON null ("not found") instead of a pruned RPC error.
	proxy.Fail(nil)
	proxy.Stale(func(call chaintest.Call) json.RawMessage {
		if call.Method == "eth_getBlockByNumber" && len(call.Params) > 0 {
			var n hexutil.Uint64
			if json.Unmarshal(call.Params[0], &n) == nil && uint64(n) < 100 {
				return json.RawMessage("null")
			}
		}
		return nil
	})
	oldestNull, err := watch.blockAt(t.Context(), olderThanPruned)
	if err != nil || oldestNull != 100 {
		t.Fatalf("blockAt(null pruned headers) = %d (%v), want 100", oldestNull, err)
	}
	proxy.Stale(nil)

	// 4. If hi itself is pruned/missing, blockAt returns an error cleanly instead of a pruned height.
	proxy.Fail(pruneHeadersBelow(cursor + 10))
	if got, err := watch.blockAt(t.Context(), olderThanPruned); err == nil {
		t.Fatalf("blockAt with pruned hi returned %d, want error", got)
	}
}
