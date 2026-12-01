package chain

import (
	"context"
	"fmt"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/ethclient"
)

type Block struct {
	Number uint64
	Hash   common.Hash
	Time   uint64
}

// Head reads the block a tag such as finalized names. Preserve the RPC hash: recomputing Ethereum headers gives a
// different hash on Tempo.
func Head(ctx context.Context, client *ethclient.Client, tag string) (Block, error) {
	var head *struct {
		Number    *hexutil.Uint64
		Hash      common.Hash
		Timestamp hexutil.Uint64
	}
	if err := client.Client().CallContext(ctx, &head, "eth_getBlockByNumber", tag, false); err != nil {
		return Block{}, err
	}
	if head == nil || head.Number == nil || head.Hash == (common.Hash{}) {
		return Block{}, fmt.Errorf("invalid %s header", tag)
	}
	return Block{Number: uint64(*head.Number), Hash: head.Hash, Time: uint64(head.Timestamp)}, nil
}
