package invoice

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"math/big"
	"slices"
	"sync"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/profile"

	"github.com/jackc/pgx/v5"
)

// FeePlan is the platform fee on new invoices: RateBps of the price, at least MinUSD, at most CapUSD.
type FeePlan struct {
	RateBps        int64
	MinUSD, CapUSD *big.Rat // nil CapUSD: no cap
}

type Quoter interface {
	NetworkFee(ctx context.Context, chainID uint64) (*big.Rat, error)
}

var ErrFeeQuote = errors.New("the network fee can't be priced right now")

// quoteWait bounds a quote, which runs under the profile's lock; a slow RPC falls back on the chain's last quote.
const quoteWait = 3 * time.Second

// Pricing: Quotes prices the network fee, Plan the platform fee; without Quotes there are no fees.
type Pricing struct {
	Quotes Quoter
	Plan   FeePlan
}

func (s *Service) SetPricing(p Pricing) {
	s.quotes, s.plan = p.Quotes, p.Plan
}

func (s *Service) networkFee(ctx context.Context, chainID uint64) (*big.Rat, error) {
	if s.quotes == nil {
		return new(big.Rat), nil
	}
	ctx, cancel := context.WithTimeout(ctx, quoteWait)
	defer cancel()
	usd, err := s.quotes.NetworkFee(ctx, chainID)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrFeeQuote, err)
	}
	return usd, nil
}

type feeQuote struct {
	usd *big.Rat
	err error
}

// prefetchFeeQuotes reads network fee quotes before acquiring the profile lock so slow RPCs do not serialize creates.
func (s *Service) prefetchFeeQuotes(ctx context.Context, profileID string, r Request, usd *big.Rat) map[uint64]feeQuote {
	if s.quotes == nil {
		return nil
	}
	var chainIDs []uint64
	if usd == nil {
		var watched bool
		if err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM chains c
			JOIN chain_cursors cur ON cur.chain_id = c.chain_id
			WHERE c.chain_id = $1 AND c.enabled)`, r.ChainID).Scan(&watched); err != nil || !watched {
			return nil
		}
		chainIDs = []uint64{r.ChainID}
	} else {
		live, ok := s.prefetchLivemode(ctx, profileID, r)
		if !ok {
			return nil
		}
		rows, err := s.pool.Query(ctx, `SELECT c.chain_id FROM chains c
			JOIN chain_cursors cur ON cur.chain_id = c.chain_id
			WHERE c.enabled AND c.chain_family = 'evm' AND c.livemode = $1`, live)
		if err != nil {
			return nil
		}
		chainIDs, err = pgx.CollectRows(rows, pgx.RowTo[uint64])
		if err != nil || len(chainIDs) == 0 {
			return nil
		}
	}
	quoted := make([]feeQuote, len(chainIDs))
	var reads sync.WaitGroup
	for i, id := range chainIDs {
		reads.Go(func() { quoted[i].usd, quoted[i].err = s.networkFee(ctx, id) })
	}
	reads.Wait()
	out := make(map[uint64]feeQuote, len(chainIDs))
	for i, id := range chainIDs {
		out[id] = quoted[i]
	}
	return out
}

func (s *Service) prefetchLivemode(ctx context.Context, profileID string, r Request) (bool, bool) {
	if r.Caller.Livemode != nil {
		return *r.Caller.Livemode, true
	}
	if follows, err := followedMode(ctx, s.pool, profileID, r); err != nil {
		return false, false
	} else if follows != nil {
		return *follows, true
	}
	var live bool
	if err := s.pool.QueryRow(ctx, "SELECT livemode FROM profiles WHERE id = $1", profileID).Scan(&live); err != nil {
		return false, false
	}
	return live, true
}

// withFees gives each option the highest network fee; payer-chooses drops a network it can't price or carry.
func (s *Service) withFees(ctx context.Context, options []accepted, chooses, clientPays bool) ([]accepted, error) {
	return s.withFeesFrom(ctx, options, chooses, clientPays, nil)
}

func (s *Service) withFeesFrom(ctx context.Context, options []accepted, chooses, clientPays bool,
	prefetched map[uint64]feeQuote) ([]accepted, error) {
	// All uncached networks at once, so a slow RPC costs one quoteWait, not one per network.
	quotes, errs := make([]*big.Rat, len(options)), make([]error, len(options))
	var reads sync.WaitGroup
	for i, o := range options {
		if q, ok := prefetched[o.chainID]; ok {
			quotes[i], errs[i] = q.usd, q.err
			continue
		}
		reads.Go(func() { quotes[i], errs[i] = s.networkFee(ctx, o.chainID) })
	}
	reads.Wait()
	var feeErr error
	var top *big.Rat
	kept := options[:0]
	for i, o := range options {
		usd, err := quotes[i], errs[i]
		if err == nil {
			_, err = s.priced(o, usd, clientPays)
		}
		if err != nil {
			feeErr = err
			continue
		}
		if top == nil || usd.Cmp(top) > 0 {
			top = usd
		}
		kept = append(kept, o)
	}
	if feeErr != nil && (!chooses || len(kept) == 0) {
		return nil, feeErr
	}
	for i, o := range kept {
		var err error
		if kept[i], err = s.priced(o, top, clientPays); err != nil {
			return nil, err
		}
	}
	return kept, nil
}

// priced adds o's fees (platform fee rounded up, 1 token = 1 USD); past a tenth they are refused, as settle() does.
func (s *Service) priced(o accepted, usd *big.Rat, clientPays bool) (accepted, error) {
	network, platform := new(big.Int), new(big.Int)
	if s.quotes != nil {
		if network = usdUnits(usd, o.decimals); network == nil {
			return o, fmt.Errorf("%w: chain %d's fee doesn't fit the token's %d decimals", ErrFeeQuote, o.chainID,
				o.decimals)
		}
		if p := s.plan; p.RateBps > 0 {
			platform.Mul(o.amount, big.NewInt(p.RateBps))
			platform.Add(platform, big.NewInt(9_999)).Quo(platform, big.NewInt(10_000))
			if p.MinUSD != nil {
				if least := usdUnits(p.MinUSD, o.decimals); least != nil && platform.Cmp(least) < 0 {
					platform.Set(least)
				}
			}
			if p.CapUSD != nil {
				if most := usdUnits(p.CapUSD, o.decimals); most != nil && platform.Cmp(most) > 0 {
					platform.Set(most)
				}
			}
		}
	}
	fees := new(big.Int).Add(network, platform)
	if clientPays {
		o.amount = new(big.Int).Add(o.amount, fees)
	}
	if new(big.Int).Mul(fees, big.NewInt(10)).Cmp(o.amount) > 0 {
		return o, fmt.Errorf("%w: the amount is too small for its fees of %s base units on chain %d", ErrInvalid,
			fees, o.chainID)
	}
	o.networkFee, o.platformFee = network, platform
	return o, nil
}

type OptionQuote struct {
	Decimals                int
	Price                   *big.Int
	NetworkFee, PlatformFee *big.Int
}

func (s *Service) QuoteFees(ctx context.Context, profileID string, r Request) ([]OptionQuote, error) {
	token, amount, usd, _, _, err := r.normalize()
	if err != nil {
		return nil, err
	}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, fmt.Errorf("quote fees: %w", err)
	}
	defer tx.Rollback(ctx)
	var kind, paidBy string
	var live bool
	if err := tx.QueryRow(ctx, "SELECT kind, fees_paid_by, livemode FROM profiles WHERE id = $1", profileID).
		Scan(&kind, &paidBy, &live); err != nil {
		return nil, fmt.Errorf("read profile fees: %w", err)
	}
	if r.Caller.Livemode != nil {
		live = *r.Caller.Livemode
	}
	options, err := s.accepted(ctx, tx, r.ChainID, token, amount, usd)
	if err != nil {
		return nil, err
	}
	// The tokens a create keeps: one network more or less changes the highest fee every option carries.
	var storeID string
	switch {
	case kind == profile.Merchant:
		store, err := profile.InvoiceStore(ctx, tx, profileID, r.StoreID)
		if errors.Is(err, profile.ErrStoreNotFound) {
			return nil, fmt.Errorf("%w: storeId is not one of the profile's stores", ErrInvalid)
		}
		if err != nil {
			return nil, err
		}
		storeID = store.ID
	case r.StoreID != "":
		return nil, fmt.Errorf("%w: storeId: only a merchant profile has stores", ErrInvalid)
	}
	off, err := profile.TokensOff(ctx, tx, profileID, storeID)
	if err != nil {
		return nil, err
	}
	shown := []accepted{}
	for _, o := range options {
		if o.live == live && !slices.Contains(off, profile.TokenPair{ChainID: o.chainID, Token: o.token}) {
			shown = append(shown, o)
		}
	}
	clientPays := cmp.Or(r.FeesPaidBy, paidBy) == FeesPaidByClient
	// As a create prices them, so the form shows the fees the invoice gets.
	priced, err := s.withFees(ctx, shown, usd != nil, clientPays)
	if err != nil {
		return nil, err
	}
	quotes := []OptionQuote{}
	for _, o := range priced {
		price := o.amount
		if clientPays {
			price = new(big.Int).Sub(o.amount, new(big.Int).Add(o.networkFee, o.platformFee))
		}
		quotes = append(quotes, OptionQuote{Decimals: o.decimals, Price: price,
			NetworkFee: o.networkFee, PlatformFee: o.platformFee})
	}
	return quotes, nil
}
