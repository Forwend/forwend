package x402

import (
	"context"
	"fmt"
	"math/big"
)

// SummaryDays are the periods a summary sums, in UTC days with today; its routes are the top TopRoutes of the longest.
var SummaryDays = []int{1, 7, 30}

const TopRoutes = 5

// Total is one token's settled agent payments.
type Total struct {
	ChainID  uint64
	Token    string
	Decimals int
	Payments int64
	Amount   *big.Int
}

type Period struct {
	Days   int
	Totals []Total // none without payments
}

type Route struct {
	URL, Description string
	Totals           []Total
}

type Summary struct {
	Periods []Period
	Routes  []Route // most payments first
}

const dailySQL = ` JOIN tokens t ON t.chain_id = x.chain_id AND t.contract = x.token_contract
	WHERE x.profile_id = $1 AND x.livemode = $2 AND ($3::uuid[] IS NULL OR x.store_id = ANY ($3))`

// Summary sums the caller's mode and stores' settled payments from the daily sums, so it reads a few rows per day.
func (s *Service) Summary(ctx context.Context, c Caller) (Summary, error) {
	out := Summary{}
	byDays := map[int]int{}
	for i, days := range SummaryDays {
		out.Periods = append(out.Periods, Period{Days: days})
		byDays[days] = i
	}
	rows, err := s.pool.Query(ctx, `SELECT d.days, x.chain_id, x.token_contract, t.decimals, sum(x.payments)::bigint,
		    sum(x.amount)::text
		FROM unnest($4::integer[]) d (days)
		JOIN x402_daily x ON x.day > (now() AT TIME ZONE 'UTC')::date - d.days`+dailySQL+`
		GROUP BY d.days, x.chain_id, x.token_contract, t.decimals
		ORDER BY d.days, x.chain_id, x.token_contract`, c.ProfileID, c.Live, c.Stores, SummaryDays)
	if err != nil {
		return Summary{}, fmt.Errorf("sum agent payments: %w", err)
	}
	for rows.Next() {
		var days int
		total, err := scanTotal(rows, &days)
		if err != nil {
			rows.Close()
			return Summary{}, fmt.Errorf("sum agent payments: %w", err)
		}
		p := &out.Periods[byDays[days]]
		p.Totals = append(p.Totals, total)
	}
	if err := rows.Err(); err != nil {
		return Summary{}, fmt.Errorf("sum agent payments: %w", err)
	}
	rows, err = s.pool.Query(ctx, `WITH month AS (SELECT x.*, t.decimals FROM x402_daily x`+dailySQL+`
		      AND x.day > (now() AT TIME ZONE 'UTC')::date - $5::integer),
		 top AS (SELECT resource, sum(payments) AS n, (array_agg(description ORDER BY day DESC))[1] AS description
		         FROM month GROUP BY resource ORDER BY n DESC, resource LIMIT $4)
		SELECT m.resource, top.description, m.chain_id, m.token_contract, m.decimals, sum(m.payments)::bigint,
		    sum(m.amount)::text
		FROM month m JOIN top USING (resource)
		GROUP BY m.resource, top.description, top.n, m.chain_id, m.token_contract, m.decimals
		ORDER BY top.n DESC, m.resource, m.chain_id, m.token_contract`,
		c.ProfileID, c.Live, c.Stores, TopRoutes, SummaryDays[len(SummaryDays)-1])
	if err != nil {
		return Summary{}, fmt.Errorf("sum agent payment routes: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var url, description string
		total, err := scanTotal(rows, &url, &description)
		if err != nil {
			return Summary{}, fmt.Errorf("sum agent payment routes: %w", err)
		}
		if n := len(out.Routes); n == 0 || out.Routes[n-1].URL != url {
			out.Routes = append(out.Routes, Route{URL: url, Description: description})
		}
		r := &out.Routes[len(out.Routes)-1]
		r.Totals = append(r.Totals, total)
	}
	if err := rows.Err(); err != nil {
		return Summary{}, fmt.Errorf("sum agent payment routes: %w", err)
	}
	return out, nil
}

// scanTotal reads a row's leading columns into lead, then its token and sums.
func scanTotal(rows interface{ Scan(...any) error }, lead ...any) (Total, error) {
	var t Total
	var amount string
	if err := rows.Scan(append(lead, &t.ChainID, &t.Token, &t.Decimals, &t.Payments, &amount)...); err != nil {
		return Total{}, err
	}
	t.Amount, _ = new(big.Int).SetString(amount, 10)
	return t, nil
}
