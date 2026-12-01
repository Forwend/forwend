//go:build x402live

package x402_test

import (
	"cmp"
	"context"
	"os"
	"strings"
	"testing"

	"github.com/ethereum/go-ethereum/crypto"
	"github.com/ethereum/go-ethereum/ethclient"
	"github.com/forwend/forwend/apps/backend/internal/chain"
	"github.com/forwend/forwend/apps/backend/internal/database"
	"github.com/forwend/forwend/apps/backend/internal/database/databasetest"
	"github.com/forwend/forwend/apps/backend/internal/x402"
	"github.com/forwend/forwend/apps/backend/internal/x402/x402test"
)

// The executor key pays 0.01 test USDC on Base Sepolia to a second key derived from it, so the money stays
// recoverable, through the facilitator in X402_FACILITATOR_URL (CDP keys if set), else x402.org's testnet one.
func TestLiveAgentPaymentSettlesOnBaseSepolia(t *testing.T) {
	ctx := context.Background()
	agent, err := crypto.HexToECDSA(strings.TrimPrefix(os.Getenv("EXECUTOR_PRIVATE_KEY"), "0x"))
	if err != nil {
		t.Fatal("EXECUTOR_PRIVATE_KEY: a funded Base Sepolia key is required")
	}
	from := crypto.PubkeyToAddress(agent.PublicKey)
	payee, err := crypto.ToECDSA(crypto.Keccak256(crypto.FromECDSA(agent), []byte("forwend x402 live payee")))
	if err != nil {
		t.Fatal(err)
	}
	pool, err := database.Open(ctx, databasetest.Migrated(t, database.Migrate))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if err := chain.EnableTestnetTokens(ctx, pool); err != nil {
		t.Fatal(err)
	}
	var profile string
	if err := pool.QueryRow(ctx, `WITH u AS (INSERT INTO users (privy_user_id) VALUES ('did:privy:live') RETURNING id),
		    p AS (INSERT INTO profiles (user_id, kind) SELECT id, 'freelancer' FROM u RETURNING id),
		    w AS (INSERT INTO profile_wallets (profile_id, provider, provider_wallet_id, chain_family, address)
		          SELECT id, 'privy', 'live', 'evm', $1 FROM p)
		SELECT id::text FROM p`, strings.ToLower(crypto.PubkeyToAddress(payee.PublicKey).Hex())).Scan(&profile); err != nil {
		t.Fatal(err)
	}
	f, err := x402.NewFacilitator(cmp.Or(os.Getenv("X402_FACILITATOR_URL"), "https://x402.org/facilitator"),
		os.Getenv("CDP_API_KEY_ID"), os.Getenv("CDP_API_KEY_SECRET"), false)
	if err != nil {
		t.Fatal(err)
	}
	s := x402.NewService(pool, f, func(uint64) (*ethclient.Client, error) {
		return ethclient.DialContext(ctx, "https://sepolia.base.org")
	})
	c := x402.Caller{ProfileID: profile}
	options, err := s.Requirements(ctx, c, "0.01")
	if err != nil {
		t.Fatal(err)
	}
	var req *x402.Requirements
	for i := range options {
		if options[i].Network == "eip155:84532" {
			req = &options[i]
		}
	}
	if req == nil {
		t.Fatalf("no Base Sepolia option: %+v", options)
	}
	header := x402test.Header(t, agent, *req, x402test.Authorization(t, from, *req))
	p, _, err := s.Pay(ctx, c, "live", x402.PayRequest{Signature: header, Price: "0.01",
		Resource: x402.Resource{URL: "https://forwend.test/live", Description: "Live test"}})
	if err != nil {
		t.Fatalf("pay: %v", err)
	}
	p, err = s.Settle(ctx, c, p.ID)
	if err != nil || p.Status != x402.Settled || len(p.TxHash) != 66 {
		t.Fatalf("settle: %+v %v", p, err)
	}
	t.Logf("settled %s on Base Sepolia: https://sepolia.basescan.org/tx/%s", p.Amount, p.TxHash)
}
