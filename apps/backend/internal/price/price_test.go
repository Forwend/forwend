package price

import (
	"context"
	"reflect"
	"testing"
	"time"
)

func TestListGivesEachEnabledTokenItsCoinPrice(t *testing.T) {
	ctx := context.Background()
	pool := migrated(t)
	const usdc, ousd, eurc = "0x75faf114eafb1bdbe2f0316df893fd58ce46aa4d", "0x20c0000000000000000000006a37da5c996874be",
		"0x1111111111111111111111111111111111111111"
	if _, err := pool.Exec(ctx, `
		WITH c AS (UPDATE chains SET enabled = true WHERE chain_id IN (421614, 42431))
		INSERT INTO tokens (chain_id, chain_family, contract, symbol, decimals, enabled)
		VALUES (421614, 'evm', $1, 'EURC', 6, true), (5042002, 'evm', '0x2222222222222222222222222222222222222222', 'USDT', 6, true)`,
		eurc); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, "UPDATE tokens SET enabled = true WHERE chain_id IN (421614, 42431)"); err != nil {
		t.Fatal(err)
	}
	fetched := time.Date(2026, 10, 28, 10, 0, 0, 0, time.UTC)
	source := fetched.Add(-2 * time.Minute)
	k := &Keeper{Pool: pool}
	if err := k.store(ctx, []Coin{{"usd-coin", "0.999542", source}}, fetched); err != nil {
		t.Fatal(err)
	}

	got, err := List(ctx, pool)
	if err != nil {
		t.Fatal(err)
	}
	want := []Token{{ChainID: 42431, Token: ousd}, {ChainID: 421614, Token: eurc}, {ChainID: 421614, Token: usdc, USD: "0.999542"}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("prices %+v", got)
	}
}
