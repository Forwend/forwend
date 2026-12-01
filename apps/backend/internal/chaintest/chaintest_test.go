package chaintest

import (
	"fmt"
	"sync"
	"testing"

	"github.com/ethereum/go-ethereum/common/hexutil"
)

func TestChainsStartedTogetherEachGetTheirOwnAnvil(t *testing.T) {
	var urls sync.Map
	for i := range 8 {
		t.Run(fmt.Sprint(i), func(t *testing.T) {
			t.Parallel()
			chainID := uint64(1000 + i)
			a := StartChain(t, chainID)
			var id hexutil.Uint64
			if err := a.RPC.Call(&id, "eth_chainId"); err != nil || uint64(id) != chainID {
				t.Fatalf("chain id %d, %v at %s; want this test's own chain %d", id, err, a.URL, chainID)
			}
			if other, taken := urls.LoadOrStore(a.URL, i); taken {
				t.Fatalf("chains %v and %d share %s", other, i, a.URL)
			}
		})
	}
}
