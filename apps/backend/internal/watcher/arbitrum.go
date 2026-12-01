package watcher

import (
	"cmp"
	"context"
	"fmt"
	"log/slog"
	"math/big"
	"slices"
	"sort"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/forwend/forwend/apps/backend/internal/chain"
)

// batchConfirmations Ethereum blocks over a block's batch let an arbitrum_batch head pass it (D-45).
const batchConfirmations = 12

var (
	// nodeInterface is Arbitrum's NodeInterface: no code, only its nodes' eth_call answers it.
	nodeInterface      = common.HexToAddress("0x00000000000000000000000000000000000000c8")
	getL1Confirmations = crypto.Keccak256([]byte("getL1Confirmations(bytes32)"))[:4]
)

// batchHead is the higher of safe and the highest judged block whose batch has batchConfirmations, each asked by the
// hash this batch's header gave. The recorded head is asked too while above safe, so its rollback check still runs.
// Any failed answer keeps safe for the round.
func (c *Chain) batchHead(ctx context.Context, h heads, judged []uint64) header {
	safe := h.confirmed
	if h.recordedHash != nil {
		judged = append(slices.Clip(judged), h.recorded)
	}
	var above []header
	seen := map[uint64]bool{}
	for _, n := range judged {
		if b, ok := h.blocks[n]; ok && n > uint64(safe.Number) && !seen[n] {
			seen[n] = true
			above = append(above, b)
		}
	}
	slices.SortFunc(above, func(a, b header) int { return cmp.Compare(a.Number, b.Number) })
	head, ok, err := highestConfirmed(above, func(block common.Hash) (uint64, error) {
		return c.l1Confirmations(ctx, block)
	})
	if err != nil {
		slog.Warn("Arbitrum batch confirmations unavailable; the head stays at safe this round", "chain", c.chainID,
			"err", chain.Redact(err))
	}
	if err != nil || !ok {
		return safe
	}
	return head
}

// highestConfirmed is the last of blocks (ascending) whose batch has batchConfirmations. Confirmations never increase
// with block number, so a binary search asks about log2(n+1) of them.
func highestConfirmed(blocks []header, confirmations func(common.Hash) (uint64, error)) (header, bool, error) {
	var failed error
	n := sort.Search(len(blocks), func(i int) bool {
		if failed != nil {
			return true
		}
		got, err := confirmations(blocks[i].Hash)
		failed = err
		return err != nil || got < batchConfirmations
	})
	if failed != nil || n == 0 {
		return header{}, false, failed
	}
	return blocks[n-1], true, nil
}

// l1Confirmations asks how many Ethereum blocks are over the batch holding block. Nitro refuses a hash it doesn't
// hold as canonical, and answers 0 before the batch is posted.
func (c *Chain) l1Confirmations(ctx context.Context, block common.Hash) (uint64, error) {
	var out hexutil.Bytes
	data := append(slices.Clone(getL1Confirmations), block[:]...)
	if err := c.rpc.CallContext(ctx, &out, "eth_call", map[string]any{"to": nodeInterface, "data": hexutil.Bytes(data)},
		"latest"); err != nil {
		return 0, fmt.Errorf("read chain %d batch confirmations of %s: %w", c.chainID, block, err)
	}
	n := new(big.Int).SetBytes(out)
	if len(out) != 32 || !n.IsUint64() {
		return 0, fmt.Errorf("read chain %d batch confirmations of %s: malformed answer %s", c.chainID, block, out)
	}
	return n.Uint64(), nil
}
