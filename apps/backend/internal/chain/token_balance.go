package chain

import (
	"context"
	"errors"
	"fmt"
	"math/big"

	"github.com/ethereum/go-ethereum"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/ethereum/go-ethereum/ethclient"
	"github.com/ethereum/go-ethereum/rpc"
)

// An empty token call cannot establish a zero balance.
var ErrNoToken = errors.New("no token contract at the block")

var TransferTopic = crypto.Keccak256Hash([]byte("Transfer(address,address,uint256)"))

func TokenBalanceAt(ctx context.Context, client *ethclient.Client, chainID uint64, token, holder string,
	block uint64) (*big.Int, error) {
	to := common.HexToAddress(token)
	out, err := client.CallContract(ctx, ethereum.CallMsg{To: &to, Data: balanceOf(holder)}, new(big.Int).SetUint64(block))
	if err != nil {
		return nil, fmt.Errorf("balanceOf %s on chain %d: %w", holder, chainID, err)
	}
	return tokenAmount(out, chainID, holder)
}

func TokenBalanceAtHash(ctx context.Context, client *ethclient.Client, chainID uint64, token, holder string, block common.Hash) (*big.Int, error) {
	out, err := CallAtHash(ctx, client, common.HexToAddress(token), balanceOf(holder), block)
	if err != nil {
		return nil, fmt.Errorf("balanceOf %s on chain %d: %w", holder, chainID, err)
	}
	return tokenAmount(out, chainID, holder)
}

type BalanceCall struct {
	Token  string
	Holder string
}

type BalanceResult struct {
	Amount *big.Int
	Err    error
}

// TokenBalancesAtHash reads several token balances at one canonical block hash in a JSON-RPC batch, splitting if the
// provider refuses the batch size. A single call is sent unbatched.
func TokenBalancesAtHash(ctx context.Context, client *ethclient.Client, chainID uint64, calls []BalanceCall,
	block common.Hash) ([]BalanceResult, error) {
	if len(calls) == 0 {
		return nil, nil
	}
	if len(calls) == 1 {
		amt, err := TokenBalanceAtHash(ctx, client, chainID, calls[0].Token, calls[0].Holder, block)
		return []BalanceResult{{Amount: amt, Err: err}}, nil
	}
	elems := make([]rpc.BatchElem, len(calls))
	outs := make([]hexutil.Bytes, len(calls))
	tag := rpc.BlockNumberOrHashWithHash(block, true)
	for i, c := range calls {
		elems[i] = rpc.BatchElem{
			Method: "eth_call",
			Args:   []any{map[string]any{"to": common.HexToAddress(c.Token), "data": hexutil.Bytes(balanceOf(c.Holder))}, tag},
			Result: &outs[i],
		}
	}
	if err := client.Client().BatchCallContext(ctx, elems); err != nil {
		if BatchTooLarge(err) {
			mid := len(calls) / 2
			left, err := TokenBalancesAtHash(ctx, client, chainID, calls[:mid], block)
			if err != nil {
				return nil, err
			}
			right, err := TokenBalancesAtHash(ctx, client, chainID, calls[mid:], block)
			if err != nil {
				return nil, err
			}
			return append(left, right...), nil
		}
		return nil, err
	}
	results := make([]BalanceResult, len(calls))
	for i, c := range calls {
		if elems[i].Error != nil {
			results[i].Err = fmt.Errorf("balanceOf %s on chain %d: %w", c.Holder, chainID, elems[i].Error)
			continue
		}
		results[i].Amount, results[i].Err = tokenAmount(outs[i], chainID, c.Holder)
	}
	return results, nil
}

// A failover must read the same canonical block, never another fork at the same height.
func CallAtHash(ctx context.Context, client *ethclient.Client, to common.Address, data []byte, block common.Hash) ([]byte, error) {
	var out hexutil.Bytes
	err := client.Client().CallContext(ctx, &out, "eth_call", map[string]any{"to": to, "data": hexutil.Bytes(data)}, rpc.BlockNumberOrHashWithHash(block, true))
	return out, err
}

// NonceAtHash is the account's nonce at a canonical block hash; ethclient's NonceAtHash accepts any fork's block.
func NonceAtHash(ctx context.Context, client *ethclient.Client, account common.Address, block common.Hash) (uint64, error) {
	var nonce hexutil.Uint64
	err := client.Client().CallContext(ctx, &nonce, "eth_getTransactionCount", account, rpc.BlockNumberOrHashWithHash(block, true))
	return uint64(nonce), err
}

func balanceOf(holder string) []byte {
	return append(common.FromHex("0x70a08231"), common.LeftPadBytes(common.HexToAddress(holder).Bytes(), 32)...)
}

func tokenAmount(out []byte, chainID uint64, holder string) (*big.Int, error) {
	switch len(out) {
	case 0:
		return nil, fmt.Errorf("balanceOf %s on chain %d: %w", holder, chainID, ErrNoToken)
	case 32:
		return new(big.Int).SetBytes(out), nil
	}
	return nil, fmt.Errorf("balanceOf %s on chain %d: %d-byte answer", holder, chainID, len(out))
}
