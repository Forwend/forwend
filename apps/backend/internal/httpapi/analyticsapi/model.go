package analyticsapi

import (
	"math/big"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/analytics"
	"github.com/forwend/forwend/apps/backend/internal/httpapi/httpio"
)

type reportJSON struct {
	Range    analytics.Range   `json:"range"` // the one asked, so a kept answer is never read as another's
	Figures  figuresJSON       `json:"figures"`
	Change   changeJSON        `json:"change"`
	Series   []pointJSON       `json:"series"`
	Profiles []profilePartJSON `json:"profiles"` // all profiles only
	Stores   []storePartJSON   `json:"stores"`   // one whole profile only
	Sources  []sourcePartJSON  `json:"sources"`
	Tokens   []tokenPartJSON   `json:"tokens"`
	Links    []linkPartJSON    `json:"links"` // one profile or store only
	Busy     []slotJSON        `json:"busy"`
}

type slotJSON struct {
	Weekday  int   `json:"weekday"`
	Hour     int   `json:"hour"`
	Payments int64 `json:"payments"`
}

type figuresJSON struct {
	VolumeUSD       *string `json:"volumeUsd"`
	Payments        int64   `json:"payments"`
	AverageUSD      *string `json:"averageUsd"`
	Started         int64   `json:"started"`
	StartedPaid     int64   `json:"startedPaid"`
	PaidBasisPoints *int64  `json:"paidBasisPoints"`
}

// changeJSON is in basis points from the period before.
type changeJSON struct {
	Volume   *int64 `json:"volume"`
	Payments *int64 `json:"payments"`
	Average  *int64 `json:"average"`
	Paid     *int64 `json:"paid"`
}

type pointJSON struct {
	Start     string  `json:"start"`
	Payments  int64   `json:"payments"`
	VolumeUSD *string `json:"volumeUsd"`
	BeforeUSD *string `json:"beforeUsd"`
}

type partJSON struct {
	Payments          int64   `json:"payments"`
	VolumeUSD         *string `json:"volumeUsd"`
	ShareBasisPoints  *int64  `json:"shareBasisPoints"`
	ChangeBasisPoints *int64  `json:"changeBasisPoints"`
}

type profilePartJSON struct {
	ProfileID string `json:"profileId"`
	partJSON
}

type storePartJSON struct {
	StoreID *string `json:"storeId"` // null: payments taken for the whole profile
	Name    *string `json:"name"`
	partJSON
}

type sourcePartJSON struct {
	Source string `json:"source"`
	partJSON
}

type tokenPartJSON struct {
	ChainID uint64 `json:"chainId"`
	Token   string `json:"token"`
	Symbol  string `json:"symbol"`
	partJSON
}

type linkPartJSON struct {
	LinkID string `json:"linkId"`
	Title  string `json:"title"`
	partJSON
}

// usd is cents as a two-place decimal.
func usd(cents *big.Int) *string {
	if cents == nil {
		return nil
	}
	s := new(big.Rat).SetFrac(cents, big.NewInt(100)).FloatString(2)
	return &s
}

func toPart(p analytics.Part) partJSON {
	return partJSON{Payments: p.Payments, VolumeUSD: usd(p.Volume), ShareBasisPoints: p.Share,
		ChangeBasisPoints: p.Change}
}

func toJSON(r analytics.Report, asked analytics.Range) reportJSON {
	f, c := r.Figures, r.Change
	out := reportJSON{
		Range: asked,
		Figures: figuresJSON{VolumeUSD: usd(f.Volume), Payments: f.Payments, AverageUSD: usd(f.Average),
			Started: f.Started, StartedPaid: f.Paid, PaidBasisPoints: f.PaidRate},
		Change: changeJSON{Volume: c.Volume, Payments: c.Payments, Average: c.Average, Paid: c.PaidRate},
		Series: []pointJSON{}, Profiles: []profilePartJSON{}, Stores: []storePartJSON{}, Sources: []sourcePartJSON{},
		Tokens: []tokenPartJSON{}, Links: []linkPartJSON{}, Busy: []slotJSON{},
	}
	for _, p := range r.Series {
		out.Series = append(out.Series, pointJSON{Start: p.Start.Format(time.DateOnly), Payments: p.Payments,
			VolumeUSD: usd(p.Volume), BeforeUSD: usd(p.Before)})
	}
	for _, p := range r.Sources {
		out.Sources = append(out.Sources, sourcePartJSON{Source: p.Key, partJSON: toPart(p)})
	}
	for _, p := range r.Tokens {
		out.Tokens = append(out.Tokens, tokenPartJSON{ChainID: p.ChainID, Token: p.Key, Symbol: p.Name,
			partJSON: toPart(p)})
	}
	for _, s := range r.Busy {
		out.Busy = append(out.Busy, slotJSON(s))
	}
	return out
}

func storesJSON(parts []analytics.Part) []storePartJSON {
	out := []storePartJSON{}
	for _, p := range parts {
		out = append(out, storePartJSON{StoreID: httpio.OrNull(p.Key), Name: httpio.OrNull(p.Name), partJSON: toPart(p)})
	}
	return out
}

func linksJSON(parts []analytics.Part) []linkPartJSON {
	out := []linkPartJSON{}
	for _, p := range parts {
		out = append(out, linkPartJSON{LinkID: p.Key, Title: p.Name, partJSON: toPart(p)})
	}
	return out
}
