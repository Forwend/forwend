// Package status reports the health of Forwend's services from what each one records (R-262).
package status

import (
	"context"
	"fmt"
	"slices"
	"sync"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/document"
	"github.com/forwend/forwend/apps/backend/internal/heartbeat"
	"github.com/forwend/forwend/apps/backend/internal/x402"
	"github.com/jackc/pgx/v5/pgxpool"
)

type State string

// States, best first; off is a service this deployment doesn't run, so it never lowers the overall status.
const (
	Operational State = "operational"
	Degraded    State = "degraded"
	Outage      State = "outage"
	Off         State = "off"
)

var rank = map[State]int{Operational: 0, Degraded: 1, Outage: 2}

const (
	fresh = 2 * time.Minute  // a service seen this recently runs
	late  = 10 * time.Minute // until this, it is slow; after, it is down
	// The worker refreshes the 1Click tokens every 10 minutes and prices every 15.
	tokensFresh, tokensLate = 30 * time.Minute, 2 * time.Hour
	pricesFresh             = time.Hour
	emailLate               = 15 * time.Minute // an email due this long and not sent
	readFor                 = 15 * time.Second // the facilitator's own call allows 10
)

type Network struct {
	ChainID uint64
	Name    string
	Live    bool
	Status  State
}

type Component struct {
	ID, Name string
	Status   State
	Networks []Network // payment detection's only
}

type Report struct {
	Status     State
	UpdatedAt  time.Time
	Components []Component
}

// Service reads the report at most once per CacheFor, so polling it never loads the database.
type Service struct {
	pool                 *pgxpool.Pool
	facilitator          *x402.Facilitator // nil: agent payments are off
	crossChain, webhooks bool
	CacheFor             time.Duration

	mu     sync.Mutex
	cached Report
}

func NewService(pool *pgxpool.Pool, facilitator *x402.Facilitator, crossChain, webhooks bool) *Service {
	return &Service{pool: pool, facilitator: facilitator, crossChain: crossChain, webhooks: webhooks,
		CacheFor: 15 * time.Second}
}

func (s *Service) Report(ctx context.Context) (Report, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.cached.UpdatedAt.IsZero() && time.Since(s.cached.UpdatedAt) < s.CacheFor {
		return s.cached, nil
	}
	// The report is everyone's: a caller that leaves mid-read must not cache its cancelled reads as an outage.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), readFor)
	defer cancel()
	r, err := s.read(ctx)
	if err != nil {
		return Report{}, err
	}
	s.cached = r
	return r, nil
}

func (s *Service) read(ctx context.Context) (Report, error) {
	r := Report{UpdatedAt: time.Now().UTC().Truncate(time.Second)}
	if err := s.pool.Ping(ctx); err != nil {
		// Without the database nothing is served, and nothing else can be read.
		r.Status = Outage
		for _, c := range components {
			r.Components = append(r.Components, Component{ID: c.id, Name: c.name, Status: Outage})
		}
		return r, nil
	}
	beats := map[string]time.Duration{}
	rows, err := s.pool.Query(ctx, `SELECT service, extract(epoch FROM now() - seen_at) FROM service_heartbeats`)
	if err != nil {
		return Report{}, fmt.Errorf("read heartbeats: %w", err)
	}
	for rows.Next() {
		var service string
		var age float64
		if err := rows.Scan(&service, &age); err != nil {
			rows.Close()
			return Report{}, fmt.Errorf("read heartbeats: %w", err)
		}
		beats[service] = seconds(age)
	}
	if err := rows.Err(); err != nil {
		return Report{}, fmt.Errorf("read heartbeats: %w", err)
	}
	networks, err := s.networks(ctx)
	if err != nil {
		return Report{}, err
	}
	var emailDue, tokens, prices *float64
	// An email is late when it was due long ago, or has been retrying since long ago; one scheduled later is not.
	if err := s.pool.QueryRow(ctx, `SELECT
		    (SELECT extract(epoch FROM now() - min(least(next_attempt_at, CASE WHEN attempts > 0 THEN created_at END)))
		     FROM outbox_events WHERE published_at IS NULL AND failed_at IS NULL
		       AND (next_attempt_at <= now() OR attempts > 0)),
		    (SELECT extract(epoch FROM now() - max(fetched_at)) FROM intents_tokens),
		    (SELECT extract(epoch FROM now() - max(fetched_at)) FROM coin_prices)`).
		Scan(&emailDue, &tokens, &prices); err != nil {
		return Report{}, fmt.Errorf("read queues: %w", err)
	}

	// Live networks decide, so a test network's RPC never shows merchants a degraded service; test networks
	// decide only where no live one is on. Each network keeps its own status in the list.
	detection := Component{Status: Operational, Networks: networks}
	live := slices.ContainsFunc(networks, func(n Network) bool { return n.Live })
	for _, n := range networks {
		if n.Live || !live {
			detection.Status = worst(detection.Status, n.Status)
		}
	}
	states := map[string]Component{
		"api":               {Status: Operational},
		"payment_detection": detection,
		"settlement":        {Status: beat(beats, heartbeat.Signer)},
		"agent_payments":    {Status: s.agentPayments(ctx)},
		"cross_chain":       {Status: s.crossChainState(tokens)},
		"webhooks":          {Status: Off},
		"email":             {Status: Off},
		"prices":            {Status: Degraded},
	}
	if s.webhooks {
		states["webhooks"] = Component{Status: beat(beats, heartbeat.Webhooks)}
	}
	// The worker beats for email only with a Resend key: without one, emails stay queued by design.
	if _, on := beats[heartbeat.Email]; on {
		email := beat(beats, heartbeat.Email)
		if email == Operational && emailDue != nil && seconds(*emailDue) > emailLate {
			email = Degraded
		}
		states["email"] = Component{Status: email}
	}
	// Prices only label amounts, so stale ones never make an outage.
	if prices != nil && seconds(*prices) <= pricesFresh {
		states["prices"] = Component{Status: Operational}
	}
	r.Status = Operational
	for _, c := range components {
		got := states[c.id]
		got.ID, got.Name = c.id, c.name
		r.Components = append(r.Components, got)
		r.Status = worst(r.Status, got.Status)
	}
	return r, nil
}

var components = []struct{ id, name string }{
	{"api", "API"},
	{"payment_detection", "Payment detection"},
	{"settlement", "Settlement"},
	{"agent_payments", "Agent payments (x402)"},
	{"cross_chain", "Cross-chain payments"},
	{"webhooks", "Webhooks"},
	{"email", "Email"},
	{"prices", "Market prices"},
}

// networks are the enabled chains, live first; each is judged by its watcher's last scan.
func (s *Service) networks(ctx context.Context) ([]Network, error) {
	rows, err := s.pool.Query(ctx, `SELECT c.chain_id, c.livemode, extract(epoch FROM now() - cc.updated_at),
		    cc.halted_at IS NOT NULL
		FROM chains c LEFT JOIN chain_cursors cc ON cc.chain_id = c.chain_id
		WHERE c.enabled ORDER BY c.livemode DESC, c.chain_id`)
	if err != nil {
		return nil, fmt.Errorf("read chain cursors: %w", err)
	}
	defer rows.Close()
	out := []Network{}
	for rows.Next() {
		var n Network
		var age *float64
		var halted *bool
		if err := rows.Scan(&n.ChainID, &n.Live, &age, &halted); err != nil {
			return nil, fmt.Errorf("read chain cursors: %w", err)
		}
		n.Name = document.NetworkName(n.ChainID)
		switch {
		case age == nil || halted != nil && *halted:
			n.Status = Outage
		default:
			n.Status = byAge(seconds(*age), fresh, late)
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

func (s *Service) agentPayments(ctx context.Context) State {
	if s.facilitator == nil {
		return Off
	}
	if _, err := s.facilitator.Supported(ctx); err != nil {
		return Outage
	}
	return Operational
}

func (s *Service) crossChainState(tokens *float64) State {
	if !s.crossChain {
		return Off
	}
	if tokens == nil {
		return Outage
	}
	return byAge(seconds(*tokens), tokensFresh, tokensLate)
}

func beat(beats map[string]time.Duration, service string) State {
	age, ok := beats[service]
	if !ok {
		return Outage
	}
	return byAge(age, fresh, late)
}

func byAge(age, fresh, late time.Duration) State {
	switch {
	case age <= fresh:
		return Operational
	case age <= late:
		return Degraded
	default:
		return Outage
	}
}

func worst(a, b State) State {
	if b == Off {
		return a
	}
	return slices.MaxFunc([]State{a, b}, func(x, y State) int { return rank[x] - rank[y] })
}

func seconds(s float64) time.Duration { return time.Duration(s * float64(time.Second)) }
