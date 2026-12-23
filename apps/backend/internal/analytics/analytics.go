// Package analytics sums payments for the Analytics page (R-266, D-131). It reads daily sums, never single payments.
package analytics

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"math/big"
	"slices"
	"time"
	_ "time/tzdata" // the api's image may have no time zones of its own

	"github.com/forwend/forwend/apps/backend/internal/price"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrInvalid = errors.New("invalid analytics request")

// Range is a period that ends today, in UTC days.
type Range string

const (
	Week    Range = "1w" // 7 days
	Month   Range = "1m" // 30 days
	Quarter Range = "3m" // 13 weeks
	Year    Range = "1y" // 12 calendar months, this one included
)

// TopLinks is how many payment links a report lists.
const TopLinks = 5

// Scope is what a report covers: the profiles in Whole, and only the stores in Stores of the other Profiles.
type Scope struct {
	Profiles []string
	Whole    []string
	Stores   []string
	Live     bool
}

// Figures are one period's. Volume and Average are USD cents, nil when a token has no price or nothing was paid.
type Figures struct {
	Volume        *big.Int
	Payments      int64
	Average       *big.Int
	Started, Paid int64  // payments made in the period, and those of them paid by now
	PaidRate      *int64 // of Started, in basis points; nil when none was started
}

// Change is from the period before, in basis points; nil when that period has nothing to compare with.
type Change struct {
	Volume, Payments, Average *int64
	PaidRate                  *int64 // the difference of the two rates
}

// Point is a day, week or month, by its first day, beside the same one of the period before.
type Point struct {
	Start          time.Time
	Payments       int64
	Volume, Before *big.Int
}

// Part is one row of a breakdown, largest volume first.
type Part struct {
	Key      string // the id, source or token contract; "" for payments in no store
	Name     string
	ChainID  uint64 // a token's
	Payments int64
	Volume   *big.Int
	Share    *int64 // of the whole volume, in basis points
	Change   *int64 // of its volume from the period before, in basis points
}

// Slot is two hours of a weekday in the reader's time zone, with the payments customers finished in them.
type Slot struct {
	Weekday  int // 1 is Monday
	Hour     int // the first of the two: 0, 2, 4 and on
	Payments int64
}

type Report struct {
	Figures                                  Figures
	Change                                   Change
	Series                                   []Point
	Profiles, Stores, Sources, Tokens, Links []Part
	Busy                                     []Slot // only those with payments, busiest first
}

type Service struct{ pool *pgxpool.Pool }

func NewService(pool *pgxpool.Pool) *Service { return &Service{pool: pool} }

// period is a range's days: today's period starts at start, and shift moves the one before onto it.
type period struct {
	start, today, beforeStart, beforeEnd time.Time
	size                                 int // days in a point; 0 for a calendar month
	shift                                string
}

func periodOf(r Range, now time.Time) (period, error) {
	today := now.UTC().Truncate(24 * time.Hour)
	ofDays := func(days, size int) (period, error) {
		start := today.AddDate(0, 0, 1-days)
		return period{start: start, today: today, beforeStart: start.AddDate(0, 0, -days),
			beforeEnd: start.AddDate(0, 0, -1), size: size, shift: fmt.Sprintf("%d days", days)}, nil
	}
	switch r {
	case Week:
		return ofDays(7, 1)
	case Month:
		return ofDays(30, 1)
	case Quarter:
		return ofDays(91, 7)
	case Year:
		start := time.Date(today.Year(), today.Month()-11, 1, 0, 0, 0, 0, time.UTC)
		beforeEnd := today.AddDate(-1, 0, 0)
		if beforeEnd.Month() != today.Month() { // February 29
			beforeEnd = beforeEnd.AddDate(0, 0, -1)
		}
		return period{start: start, today: today, beforeStart: start.AddDate(-1, 0, 0), beforeEnd: beforeEnd,
			shift: "1 year"}, nil
	}
	return period{}, fmt.Errorf("%w: range must be 1w, 1m, 3m or 1y", ErrInvalid)
}

func (p period) points() []Point {
	var out []Point
	for at := p.start; !at.After(p.today); {
		out = append(out, Point{Start: at, Volume: new(big.Int), Before: new(big.Int)})
		if p.size == 0 {
			at = at.AddDate(0, 1, 0)
		} else {
			at = at.AddDate(0, 0, p.size)
		}
	}
	return out
}

const scopeSQL = ` x WHERE x.profile_id = ANY (@profiles::uuid[]) AND x.livemode = @live
	AND (x.profile_id = ANY (@whole::uuid[]) OR x.store_id = ANY (@stores::uuid[]))
	AND (x.day BETWEEN @start::date AND @today::date OR x.day BETWEEN @beforeStart::date AND @beforeEnd::date)`

// One pass over the daily sums answers every figure. Cents are cut once per sum, as the app's other totals are, and
// a sum with an unpriced token is null, never a guess.
const paidSQL = `WITH scoped AS (
	SELECT profile_id, day, store_id, source, link_id, chain_id, token_contract, payments, amount
	FROM payments_daily` + scopeSQL + `
	UNION ALL SELECT profile_id, day, store_id, 'agent', NULL, chain_id, token_contract, payments, amount
	FROM x402_daily` + scopeSQL + `
), valued AS (
	SELECT s.*, s.day >= @start::date AS now, t.symbol,
	    CASE WHEN @size::int > 0 THEN @start::date + (a.day - @start::date) / @size::int * @size::int
	         ELSE date_trunc('month', a.day::timestamp)::date END AS point,
	    s.amount * c.usd * 10::numeric ^ (2 - t.decimals) AS cents
	FROM scoped s JOIN tokens t ON t.chain_id = s.chain_id AND t.contract = s.token_contract
	LEFT JOIN unnest(@symbols::text[], @coins::text[]) AS m (symbol, coin_id) ON m.symbol = t.symbol
	LEFT JOIN coin_prices c ON c.coin_id = m.coin_id
	CROSS JOIN LATERAL (SELECT CASE WHEN s.day >= @start::date THEN s.day
	    ELSE (s.day + @shift::interval)::date END AS day) a
), sums AS (
	SELECT CASE WHEN grouping(point) = 0 THEN 'point' WHEN grouping(profile_id) = 0 THEN 'profile'
	        WHEN grouping(store_id) = 0 THEN 'store' WHEN grouping(source) = 0 THEN 'source'
	        WHEN grouping(link_id) = 0 THEN 'link' WHEN grouping(chain_id) = 0 THEN 'token' ELSE 'total' END AS kind,
	    now, coalesce(point::text, profile_id::text, store_id::text, source, link_id::text, token_contract, '') AS key,
	    store_id, link_id, chain_id, symbol, sum(payments)::bigint AS payments,
	    CASE WHEN count(cents) = count(*) THEN trunc(sum(cents))::text END AS cents
	FROM valued
	GROUP BY now, GROUPING SETS ((), (point), (profile_id), (store_id), (source), (link_id),
	    (chain_id, token_contract, symbol))
)
SELECT s.kind, s.now, s.key, coalesce(st.name, l.title, s.symbol, ''), coalesce(s.chain_id, 0), s.payments, s.cents
FROM sums s LEFT JOIN stores st ON st.id = s.store_id LEFT JOIN payment_links l ON l.id = s.link_id`

// Hours come back in UTC and are placed in Go: a year has at most 8,784, and the database may lack a zone's old name.
const hoursSQL = `SELECT x.day, x.hour, sum(x.payments)::bigint FROM payments_hourly` + scopeSQL + `
	AND x.day >= @start::date GROUP BY 1, 2`

const startedSQL = `SELECT x.day >= @start::date, sum(x.started)::bigint, sum(x.paid)::bigint
	FROM payments_started_daily` + scopeSQL + ` GROUP BY 1`

// zoneOf is the time zone a browser names, such as Europe/Kyiv; UTC when it names none.
func zoneOf(name string) (*time.Location, error) {
	zone, err := time.LoadLocation(name)
	if err != nil || name == "Local" { // Local is this server's
		return nil, fmt.Errorf("%w: timeZone must be an IANA time zone", ErrInvalid)
	}
	return zone, nil
}

func (s *Service) Read(ctx context.Context, scope Scope, r Range, timeZone string, now time.Time) (Report, error) {
	p, err := periodOf(r, now)
	if err != nil {
		return Report{}, err
	}
	zone, err := zoneOf(timeZone)
	if err != nil {
		return Report{}, err
	}
	symbols, coins := price.Coins()
	args := pgx.NamedArgs{"profiles": scope.Profiles, "whole": scope.Whole, "stores": scope.Stores, "live": scope.Live,
		"start": p.start, "today": p.today, "beforeStart": p.beforeStart, "beforeEnd": p.beforeEnd, "size": p.size,
		"shift": p.shift, "symbols": symbols, "coins": coins}
	out := Report{Series: p.points()}
	figures, before := Figures{Volume: new(big.Int)}, Figures{Volume: new(big.Int)}
	type partKey struct {
		kind, key string
		chainID   uint64
	}
	volumesBefore := map[partKey]*big.Int{}
	batch := &pgx.Batch{}
	batch.Queue(paidSQL, args).Query(func(rows pgx.Rows) error {
		var kind, key, name string
		var current bool
		var chainID uint64
		var payments int64
		var cents *string
		_, err := pgx.ForEachRow(rows, []any{&kind, &current, &key, &name, &chainID, &payments, &cents}, func() error {
			var volume *big.Int
			if cents != nil {
				volume, _ = new(big.Int).SetString(*cents, 10)
			}
			part := Part{Key: key, Name: name, ChainID: chainID, Payments: payments, Volume: volume}
			if !current && kind != "total" && kind != "point" {
				volumesBefore[partKey{kind, key, chainID}] = volume
				return nil
			}
			switch kind {
			case "total":
				f := &before
				if current {
					f = &figures
				}
				f.Volume, f.Payments = volume, payments
			case "point":
				i := slices.IndexFunc(out.Series, func(at Point) bool { return at.Start.Format(time.DateOnly) == key })
				if i < 0 {
					return fmt.Errorf("day %s is outside the period", key)
				}
				if current {
					out.Series[i].Volume, out.Series[i].Payments = volume, payments
				} else {
					out.Series[i].Before = volume
				}
			case "profile":
				out.Profiles = append(out.Profiles, part)
			case "store":
				out.Stores = append(out.Stores, part)
			case "source":
				out.Sources = append(out.Sources, part)
			case "token":
				out.Tokens = append(out.Tokens, part)
			case "link":
				if key != "" { // paid without a link
					out.Links = append(out.Links, part)
				}
			}
			return nil
		})
		return err
	})
	batch.Queue(startedSQL, args).Query(func(rows pgx.Rows) error {
		var current bool
		var started, paid int64
		_, err := pgx.ForEachRow(rows, []any{&current, &started, &paid}, func() error {
			f := &before
			if current {
				f = &figures
			}
			f.Started, f.Paid = started, paid
			return nil
		})
		return err
	})
	batch.Queue(hoursSQL, args).Query(func(rows pgx.Rows) error {
		var day time.Time
		var hour int
		var payments int64
		slots := map[[2]int]int64{}
		_, err := pgx.ForEachRow(rows, []any{&day, &hour, &payments}, func() error {
			at := day.Add(time.Duration(hour) * time.Hour).In(zone)
			slots[[2]int{(int(at.Weekday())+6)%7 + 1, at.Hour() / 2 * 2}] += payments
			return nil
		})
		for at, n := range slots {
			out.Busy = append(out.Busy, Slot{Weekday: at[0], Hour: at[1], Payments: n})
		}
		slices.SortFunc(out.Busy, func(a, b Slot) int {
			return cmp.Or(cmp.Compare(b.Payments, a.Payments), cmp.Compare(a.Weekday, b.Weekday), cmp.Compare(a.Hour, b.Hour))
		})
		return err
	})
	if err := s.pool.SendBatch(ctx, batch).Close(); err != nil {
		return Report{}, fmt.Errorf("read analytics: %w", err)
	}
	for _, f := range []*Figures{&figures, &before} {
		if f.Volume != nil && f.Payments > 0 {
			f.Average = new(big.Int).Quo(f.Volume, big.NewInt(f.Payments))
		}
		f.PaidRate = basisPoints(big.NewInt(f.Paid), big.NewInt(f.Started))
	}
	out.Figures = figures
	out.Change = Change{Volume: growth(figures.Volume, before.Volume), Average: growth(figures.Average, before.Average),
		Payments: growth(big.NewInt(figures.Payments), big.NewInt(before.Payments))}
	if figures.PaidRate != nil && before.PaidRate != nil {
		points := *figures.PaidRate - *before.PaidRate
		out.Change.PaidRate = &points
	}
	for kind, parts := range map[string][]Part{"profile": out.Profiles, "store": out.Stores, "source": out.Sources,
		"token": out.Tokens, "link": out.Links} {
		for i, part := range parts {
			parts[i].Share = basisPoints(part.Volume, figures.Volume)
			parts[i].Change = growth(part.Volume, volumesBefore[partKey{kind, part.Key, part.ChainID}])
		}
		slices.SortFunc(parts, largestFirst)
	}
	out.Links = out.Links[:min(len(out.Links), TopLinks)]
	return out, nil
}

func largestFirst(a, b Part) int {
	volume := func(p Part) *big.Int {
		if p.Volume == nil {
			return new(big.Int)
		}
		return p.Volume
	}
	return cmp.Or(volume(b).Cmp(volume(a)), cmp.Compare(b.Payments, a.Payments), cmp.Compare(a.ChainID, b.ChainID),
		cmp.Compare(a.Key, b.Key))
}

// maxBasisPoints keeps a jump from a cent to a fortune inside what JSON numbers hold exactly.
const maxBasisPoints = 1_000_000_000

// basisPoints is part of whole; nil without both, or when whole is 0.
func basisPoints(part, whole *big.Int) *int64 {
	if part == nil || whole == nil || whole.Sign() == 0 {
		return nil
	}
	n := new(big.Int).Mul(part, big.NewInt(10_000))
	n.Quo(n, whole)
	if limit := big.NewInt(maxBasisPoints); n.Cmp(limit) > 0 {
		n = limit
	}
	out := n.Int64()
	return &out
}

func growth(now, before *big.Int) *int64 {
	if now == nil || before == nil {
		return nil
	}
	return basisPoints(new(big.Int).Sub(now, before), before)
}
