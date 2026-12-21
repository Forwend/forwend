package x402

import (
	"context"
	"fmt"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/ethclient"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Service struct {
	pool        *pgxpool.Pool
	facilitator *Facilitator // nil: x402 is off
	chains      Chains       // nil: a settling payment waits for its facilitator's answer
	now         func() time.Time
}

// Chains is a chain's RPC client, which reads what became of a settling payment.
type Chains func(chainID uint64) (*ethclient.Client, error)

// NewService with a nil facilitator answers requirements, pay and settle with ErrUnavailable.
func NewService(pool *pgxpool.Pool, f *Facilitator, chains Chains) *Service {
	return &Service{pool: pool, facilitator: f, chains: chains, now: time.Now}
}

// Caller is who asks: Store is a store key's store, "" for none; Stores is nil when every store is in reach.
type Caller struct {
	ProfileID, Store string
	Live             bool
	Stores           []string
}

// option is a token a profile takes x402 payments in.
type option struct {
	chainID               uint64
	token, wallet, symbol string
	decimals              int
	Requirements
}

// Requirements is the ways to pay price: USDC on each network of the caller's mode that the profile and its store
// accept and the facilitator settles, to the profile wallet.
func (s *Service) Requirements(ctx context.Context, c Caller, price string) ([]Requirements, error) {
	options, err := s.options(ctx, c, price)
	if err != nil {
		return nil, err
	}
	out := make([]Requirements, len(options))
	for i, o := range options {
		out[i] = o.Requirements
	}
	return out, nil
}

func (s *Service) options(ctx context.Context, c Caller, price string) ([]option, error) {
	if s.facilitator == nil {
		return nil, fmt.Errorf("%w: this server has no X402_FACILITATOR_URL", ErrUnavailable)
	}
	usd, err := parsePrice(price)
	if err != nil {
		return nil, err
	}
	supported, err := s.facilitator.Supported(ctx)
	if err != nil {
		return nil, err
	}
	rows, err := s.pool.Query(ctx, `SELECT t.chain_id, t.contract, t.symbol, t.decimals, t.eip3009_name, t.eip3009_version,
		    w.address
		FROM tokens t JOIN chains c ON c.chain_id = t.chain_id
		JOIN profile_wallets w ON w.profile_id = $1 AND w.chain_family = c.chain_family
		WHERE t.enabled AND c.enabled AND c.livemode = $2 AND t.eip3009_name IS NOT NULL
		  AND NOT EXISTS (SELECT 1 FROM profile_tokens_off pto
		                  WHERE pto.profile_id = $1 AND pto.chain_id = t.chain_id AND pto.token_contract = t.contract)
		  AND NOT EXISTS (SELECT 1 FROM store_tokens_off sto
		                  WHERE sto.store_id = nullif($3, '')::uuid AND sto.chain_id = t.chain_id AND sto.token_contract = t.contract)
		ORDER BY t.chain_id, t.contract`, c.ProfileID, c.Live, c.Store)
	if err != nil {
		return nil, fmt.Errorf("read x402 tokens: %w", err)
	}
	all, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (option, error) {
		var o option
		err := row.Scan(&o.chainID, &o.token, &o.symbol, &o.decimals, &o.Extra.Name, &o.Extra.Version, &o.wallet)
		o.Scheme, o.Network, o.MaxTimeoutSeconds = Scheme, Network(o.chainID), MaxTimeoutSeconds
		o.Asset, o.PayTo = common.HexToAddress(o.token).Hex(), common.HexToAddress(o.wallet).Hex()
		return o, err
	})
	if err != nil {
		return nil, fmt.Errorf("read x402 tokens: %w", err)
	}
	var out []option
	for _, o := range all {
		if !supported[o.Network] {
			continue
		}
		amount, err := units(usd, o.decimals)
		if err != nil {
			return nil, err
		}
		o.Amount = amount.String()
		out = append(out, o)
	}
	return out, nil
}
