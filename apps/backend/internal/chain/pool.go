package chain

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math"
	"math/rand/v2"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/ethereum/go-ethereum/common/hexutil"
)

const (
	// attemptTimeout bounds one request to one endpoint: a slower endpoint rests and the request moves on.
	attemptTimeout = 5 * time.Second
	restBase       = time.Second
	restMax        = 5 * time.Minute
	RequestTimeout = 30 * time.Second
	healthInterval = 30 * time.Second
	// measureMemory: an endpoint unused this long is measured afresh, so one slow answer doesn't bench it for good.
	measureMemory = 10 * time.Minute
	// refusalMemory: an endpoint whose plan changed is tried with larger requests again after this.
	refusalMemory = time.Hour
)

type endpoint struct {
	url         string // secret: never log or return
	host        string
	name        string // configured non-secret endpoint ID
	tier        Tier
	budgetGroup string
	sock        *socket // a wss endpoint; nil for https
	checkedAt   time.Time
	probing     bool // exclusive initial/recovery probe
	rechecking  bool // routine periodic re-check while healthy endpoint stays serving

	checked      bool
	batchChecked bool
	wrong        bool // serves another chain: never used
	failures     int  // in a row
	restUntil    time.Time
	next         time.Time // pacing: the earliest start of its next request

	latency            time.Duration
	failRate           float64
	usedAt             time.Time
	refusedBlocks      uint64
	refusedCalls       int
	refusedAddresses   int
	refusedAddressless bool
	refusedAt          time.Time
}

// cost is the expected answer time once the endpoint is free; an unmeasured one costs nothing, so it gets measured.
func (e *endpoint) cost(now time.Time) time.Duration {
	if now.Sub(e.usedAt) > measureMemory {
		return 0
	}
	return time.Duration(float64(e.latency) * (1 + 4*e.failRate))
}

func (e *endpoint) refuses(r request, now time.Time) bool {
	if e.sock != nil && r.calls > socketBatch {
		return true
	}
	if now.Sub(e.refusedAt) > refusalMemory {
		return false
	}
	return r.blocks > 0 && e.refusedBlocks > 0 && r.blocks >= e.refusedBlocks ||
		r.calls > 1 && e.refusedCalls > 0 && r.calls >= e.refusedCalls ||
		r.addresses > 1 && e.refusedAddresses > 0 && r.addresses >= e.refusedAddresses ||
		r.blocks > 0 && r.addresses == 0 && e.refusedAddressless
}

type pool struct {
	chainID    uint64
	perCall    time.Duration
	timeout    time.Duration // per attempt
	maxHeadAge time.Duration
	confirmTag string
	http       *http.Client
	budget     *Budget

	mu        sync.Mutex
	changed   chan struct{}
	endpoints []*endpoint // private first, then priority and ID
}

type transport struct {
	p *pool
}

func (r transport) RoundTrip(req *http.Request) (*http.Response, error) {
	body, err := io.ReadAll(req.Body)
	req.Body.Close()
	if err != nil {
		return nil, err
	}
	return r.p.do(req.Context(), req.Header, body)
}

var ErrUnavailable = errors.New("RPC endpoints unavailable")

// do sends a too-large request to the other endpoints first; the caller narrows only when every one refuses.
func (p *pool) do(ctx context.Context, header http.Header, body []byte) (*http.Response, error) {
	r, err := parseRequest(body)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, RequestTimeout)
	defer cancel()
	res, sent, err := p.try(ctx, r, header, body, map[*endpoint]bool{})
	if err == nil && sent != nil && r.broadcast {
		go p.echo(header.Clone(), body, r, sent)
	}
	return res, err
}

// echo resends a signed transaction via another host, so a node that drops it can't hold a settlement back.
func (p *pool) echo(header http.Header, body []byte, r request, sent *endpoint) {
	// The request limit, not one attempt's: a hung endpoint then rests on its attempt timeout and the next one gets it.
	ctx, cancel := context.WithTimeout(context.Background(), RequestTimeout)
	defer cancel()
	sameHost := map[*endpoint]bool{}
	for _, e := range p.endpoints {
		if e.host == sent.host {
			sameHost[e] = true
		}
	}
	if res, _, err := p.try(ctx, r, header, body, sameHost); err == nil {
		res.Body.Close()
	}
}

// try sends body to the best untried endpoint until one answers; nil with the refusal every endpoint gave.
func (p *pool) try(ctx context.Context, r request, header http.Header, body []byte, tried map[*endpoint]bool) (*http.Response, *endpoint, error) {
	var refused *http.Response
	refusedMissing, missed := false, 0
	var full error // the budget error of an endpoint left out for its full group
	// A miss is the answer only when every endpoint gave it: one that failed or rests may hold the data.
	answer := func() (*http.Response, *endpoint, error) {
		if refusedMissing && missed < p.serving() {
			refused.Body.Close()
			return nil, nil, fmt.Errorf("chain %d: %w", p.chainID, ErrUnavailable)
		}
		return refused, nil, nil
	}
	for len(tried) < len(p.endpoints) {
		e, at, kind, err := p.pick(ctx, r, tried)
		if err != nil {
			var pending probePending
			if errors.As(err, &pending) {
				select {
				case <-ctx.Done():
					return nil, nil, ctx.Err()
				case <-pending.done:
					continue
				}
			}
			if refused != nil && errors.Is(err, ErrUnavailable) {
				return answer()
			}
			if full != nil && errors.Is(err, ErrUnavailable) {
				return nil, nil, full
			}
			return nil, nil, err
		}
		tried[e] = true
		if err = sleepUntil(ctx, at); err != nil {
			p.release(e, kind)
			return nil, nil, err
		}
		if p.resting(e) {
			p.release(e, kind)
			continue
		}
		if kind == probeAfter {
			go p.recheckAfter(ctx.Value(recheckAfterKey{}).(<-chan struct{}), e, header.Clone())
			kind = probeNone
		}
		res, err := p.send(ctx, e, r, header, body, kind)
		// send always clears e.rechecking once its periodic check finishes, before post runs.
		if kind == probeRecheck {
			kind = probeNone
		}
		var budgetErr budgetError
		if errors.As(err, &budgetErr) {
			p.release(e, kind)
			if errors.Is(err, errBudgetFull) {
				full = err
				continue
			}
			return nil, nil, err
		}
		if ctx.Err() != nil {
			p.release(e, kind)
			return nil, nil, ctx.Err()
		}
		var size refusal
		if errors.As(err, &size) {
			if size.missing {
				missed++
			} else {
				p.refused(e, r, size)
			}
			p.done(e, nil, kind)
			if size.missing && refused != nil && !refusedMissing {
				size.res.Body.Close()
			} else {
				if refused != nil {
					refused.Body.Close()
				}
				refused, refusedMissing = size.res, size.missing
			}
			continue
		}
		p.done(e, err, kind)
		if ctx.Err() != nil {
			return nil, nil, ctx.Err()
		}
		if err == nil {
			if refused != nil {
				refused.Body.Close()
			}
			return res, e, nil
		}
	}
	if refused != nil {
		return answer()
	}
	if full != nil {
		return nil, nil, full
	}
	return nil, nil, fmt.Errorf("chain %d: %w", p.chainID, ErrUnavailable)
}

// refusal is an answer refusing the request's size or lacking its block: the endpoint works, another may answer.
type refusal struct {
	res         *http.Response
	batch       bool
	addresses   bool
	addressless bool
	missing     bool
}

func (refusal) Error() string { return "request size refused" }

func (p *pool) refused(e *endpoint, r request, size refusal) {
	p.mu.Lock()
	defer p.mu.Unlock()
	now := time.Now()
	if now.Sub(e.refusedAt) > refusalMemory {
		e.refusedBlocks, e.refusedCalls, e.refusedAddresses, e.refusedAddressless = 0, 0, 0, false
	}
	// A refused single block is its result size, as with log spam: no endpoint does better, so nothing is learned.
	switch {
	case size.addressless && !e.refusedAddressless:
		e.refusedAddressless = true
	case size.batch && (e.refusedCalls == 0 || r.calls < e.refusedCalls):
		e.refusedCalls = r.calls
	case size.addresses && (e.refusedAddresses == 0 || r.addresses < e.refusedAddresses):
		e.refusedAddresses = r.addresses
	case !size.batch && !size.addresses && !size.addressless && r.blocks > 1 && (e.refusedBlocks == 0 || r.blocks < e.refusedBlocks):
		e.refusedBlocks = r.blocks
	default:
		return
	}
	e.refusedAt = now
	slog.Info("RPC refuses a request size", "chain", p.chainID, "rpc", e.name, "blocks", e.refusedBlocks, "calls", e.refusedCalls,
		"addresses", e.refusedAddresses, "addressless", e.refusedAddressless)
}

type probeKind uint8

const (
	probeNone probeKind = iota
	probeInitial
	probeRecheck
	probeAfter // due, but made only after the quote that found it
)

type probePending struct{ done <-chan struct{} }

func (probePending) Error() string { return "RPC health probe pending" }

func (p *pool) changedLocked() {
	if p.changed != nil {
		close(p.changed)
	}
	p.changed = make(chan struct{})
}

func (p *pool) release(e *endpoint, kind probeKind) {
	switch kind {
	case probeInitial:
		p.mu.Lock()
		e.probing = false
		p.changedLocked()
		p.mu.Unlock()
	case probeRecheck:
		p.mu.Lock()
		e.rechecking = false
		p.mu.Unlock()
	}
}

type noRecheckKey struct{}

// WithoutRecheck lets a read skip a working endpoint's routine check, which stays due for the next other request.
// Only for reads at a block hash: a node that fell behind misses the block instead of answering wrong.
func WithoutRecheck(ctx context.Context) context.Context {
	return context.WithValue(ctx, noRecheckKey{}, true)
}

type recheckAfterKey struct{}

// RecheckAfter lets reads skip a working endpoint's routine check too, and makes that check once the caller cancels
// ctx. Until then it stays due for every other request.
// Only for a quote: a checked read must repeat its figures before money moves.
func RecheckAfter(ctx context.Context) (context.Context, context.CancelFunc) {
	ctx, cancel := context.WithCancel(ctx)
	return context.WithValue(ctx, recheckAfterKey{}, ctx.Done()), cancel
}

// recheckAfter makes the check a quote left due, unless another request made it. Like a first check, it keeps the
// endpoint from every request that needs a check until it passes.
func (p *pool) recheckAfter(quoted <-chan struct{}, e *endpoint, header http.Header) {
	<-quoted
	p.mu.Lock()
	now := time.Now()
	if !e.checked || e.failures > 0 || e.probing || e.rechecking || e.restUntil.After(now) || now.Sub(e.checkedAt) < healthInterval {
		p.mu.Unlock()
		return
	}
	e.probing = true
	p.mu.Unlock()
	ctx, cancel := context.WithTimeout(context.Background(), RequestTimeout)
	defer cancel()
	err := p.check(ctx, e, header)
	if ctx.Err() != nil || errors.As(err, new(budgetError)) {
		p.release(e, probeInitial)
		return
	}
	p.done(e, err, probeInitial)
}

// pick prefers an endpoint not known to refuse the size, then a private one, then the soonest expected answer.
func (p *pool) pick(ctx context.Context, r request, tried map[*endpoint]bool) (*endpoint, time.Time, probeKind, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	now := time.Now()
	pending, late := false, false
	var best *endpoint
	var bestAt time.Time
	var bestRefuses, bestPublic bool
	var bestCost time.Duration
	unchecked := ctx.Value(noRecheckKey{}) != nil || ctx.Value(recheckAfterKey{}) != nil
	for _, e := range p.endpoints {
		// A read that waits for no routine check doesn't wait for a quote's late one either.
		probing := e.probing && !(unchecked && e.checked && e.failures == 0)
		if !tried[e] && !e.wrong && probing {
			pending = true
		}
		if tried[e] || e.wrong || probing || e.restUntil.After(now) {
			continue
		}
		at := now
		if e.next.After(at) {
			at = e.next
		}
		if deadline, ok := ctx.Deadline(); ok && at.After(deadline) {
			late = true
			continue
		}
		refuses, public := e.refuses(r, now), e.tier == Public
		cost := at.Sub(now) + p.budget.queue(e.budgetGroup, now) + e.cost(now)
		better := best == nil
		switch {
		case better:
		case refuses != bestRefuses:
			better = !refuses
		case public != bestPublic:
			better = !public
		default:
			better = cost < bestCost
		}
		if better {
			best, bestAt, bestRefuses, bestPublic, bestCost = e, at, refuses, public, cost
		}
	}
	if best != nil {
		best.next = bestAt.Add(time.Duration(r.calls) * p.perCall)
		switch {
		case !best.checked || best.failures > 0:
			best.probing = true
			return best, bestAt, probeInitial, nil
		case now.Sub(best.checkedAt) >= healthInterval && !best.rechecking && ctx.Value(noRecheckKey{}) == nil:
			if ctx.Value(recheckAfterKey{}) != nil {
				return best, bestAt, probeAfter, nil
			}
			best.rechecking = true
			return best, bestAt, probeRecheck, nil
		default:
			return best, bestAt, probeNone, nil
		}
	}
	if late {
		return nil, time.Time{}, probeNone, context.DeadlineExceeded
	}
	if pending {
		if p.changed == nil {
			p.changed = make(chan struct{})
		}
		return nil, time.Time{}, probeNone, probePending{p.changed}
	}
	return nil, time.Time{}, probeNone, fmt.Errorf("chain %d: %w", p.chainID, ErrUnavailable)
}

func (p *pool) done(e *endpoint, failure error, kind probeKind) {
	p.mu.Lock()
	if kind == probeInitial {
		e.probing = false
		p.changedLocked()
	}
	if failure == nil {
		e.failRate *= 0.8
		if !e.restUntil.After(time.Now()) {
			e.failures = 0
		}
		p.mu.Unlock()
		return
	}
	e.failRate = 0.8*e.failRate + 0.2
	if e.restUntil.After(time.Now()) {
		p.mu.Unlock()
		return // a request sent before this rest began: the rest already counts its failure
	}
	e.failures++
	n := e.failures
	if errors.As(failure, new(lasting)) {
		n = math.MaxInt
	}
	rest := restFor(n, rand.Float64())
	var retry retryAfter
	if errors.As(failure, &retry) {
		rest = max(rest, retry.delay)
	}
	e.restUntil = time.Now().Add(rest)
	e.checked = false
	if errors.As(failure, new(hostDown)) {
		for _, other := range p.endpoints {
			if other.host == e.host && other.restUntil.Before(e.restUntil) {
				other.failures, other.restUntil = max(other.failures, e.failures), e.restUntil
				other.checked = false
			}
		}
	}
	p.mu.Unlock()
	slog.Warn("RPC rests", "chain", p.chainID, "rpc", e.name, "for", rest.Round(time.Millisecond), "err", failure)
}

func (p *pool) answered() (ok, all int) {
	p.mu.Lock()
	defer p.mu.Unlock()
	good, hosts := map[string]bool{}, map[string]bool{}
	for _, e := range p.endpoints {
		hosts[e.host] = true
		if e.checked && !e.wrong && e.failures == 0 {
			good[e.host] = true
		}
	}
	return len(good), len(hosts)
}

func (p *pool) serving() int {
	p.mu.Lock()
	defer p.mu.Unlock()
	n := 0
	for _, e := range p.endpoints {
		if !e.wrong {
			n++
		}
	}
	return n
}

func (p *pool) resting(e *endpoint) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	return e.restUntil.After(time.Now())
}

// restFor's second half is random (0 ≤ jitter < 1) so endpoints that failed together don't come back at once.
func restFor(failures int, jitter float64) time.Duration {
	d := restMax
	if failures <= 16 {
		d = min(restMax, restBase<<(failures-1))
	}
	return d/2 + time.Duration(jitter*float64(d/2))
}

func (p *pool) send(ctx context.Context, e *endpoint, r request, header http.Header, body []byte, kind probeKind) (*http.Response, error) {
	switch kind {
	case probeInitial:
		if err := p.check(ctx, e, header); err != nil {
			return nil, err
		}
	case probeRecheck:
		if err := p.checkRecheck(ctx, e, header); err != nil {
			return nil, err
		}
	}
	return p.post(ctx, e, r, header, body)
}

func (p *pool) checkRecheck(ctx context.Context, e *endpoint, header http.Header) error {
	defer func() {
		p.mu.Lock()
		e.rechecking = false
		p.mu.Unlock()
	}()
	return p.check(ctx, e, header)
}

type probeHeader struct {
	Number    *hexutil.Uint64
	Timestamp *hexutil.Uint64
	Hash      string
}

func (p *pool) check(ctx context.Context, e *endpoint, header http.Header) error {
	if p.maxHeadAge == 0 {
		return p.checkSequential(ctx, e, header, nil)
	}
	tags := []string{"latest", "finalized"}
	if p.confirmTag == "safe" {
		tags = []string{"safe", "latest", "finalized"} // before latest: a block made between the reads can't fail it
	}
	p.mu.Lock()
	skipBatch := e.refuses(request{calls: 1 + len(tags)}, time.Now())
	p.mu.Unlock()
	if skipBatch {
		return p.checkSequential(ctx, e, header, tags)
	}
	return p.checkBatched(ctx, e, header, tags)
}

func (p *pool) checkBatched(ctx context.Context, e *endpoint, header http.Header, tags []string) error {
	var buf bytes.Buffer
	buf.WriteString(`[{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}`)
	for i, tag := range tags {
		fmt.Fprintf(&buf, `,{"jsonrpc":"2.0","id":%d,"method":"eth_getBlockByNumber","params":[%q,false]}`, i+2, tag)
	}
	buf.WriteByte(']')
	batchBody := buf.Bytes()
	r, err := parseRequest(batchBody)
	if err != nil {
		return err
	}
	res, err := p.post(ctx, e, r, header, batchBody)
	var size refusal
	if errors.As(err, &size) {
		size.res.Body.Close()
		if size.batch {
			p.refused(e, r, size)
			return p.checkSequential(ctx, e, header, tags)
		}
		return fmt.Errorf("%s: health check refused", e.name)
	}
	if err != nil {
		p.mu.Lock()
		batchOK := e.batchChecked
		p.mu.Unlock()
		if !batchOK && isBatchCheckError(err) {
			if seqErr := p.checkSequential(ctx, e, header, tags); seqErr == nil {
				p.refused(e, r, refusal{batch: true})
				return nil
			}
		}
		return err
	}
	var answers []response
	err = json.NewDecoder(res.Body).Decode(&answers)
	res.Body.Close()
	if err != nil {
		return fmt.Errorf("%s: invalid health check batch", e.name)
	}
	byID := make(map[string]response, len(answers))
	for _, a := range answers {
		byID[string(a.ID)] = a
	}
	chainAnswer, ok := byID["1"]
	var chainID *hexutil.Uint64
	if !ok || chainAnswer.Error != nil || json.Unmarshal(chainAnswer.Result, &chainID) != nil || chainID == nil {
		return fmt.Errorf("%s: no chain ID", e.name)
	}
	if uint64(*chainID) != p.chainID {
		p.mu.Lock()
		e.wrong = true
		p.mu.Unlock()
		return lasting{fmt.Errorf("%s: wrong chain", e.name)}
	}
	var safe uint64
	for i, tag := range tags {
		a, ok := byID[strconv.Itoa(i+2)]
		var head *probeHeader
		if !ok || a.Error != nil || json.Unmarshal(a.Result, &head) != nil {
			return fmt.Errorf("%s: required %s header unavailable", e.name, tag)
		}
		if err := p.validateProbeHeader(e, tag, head, &safe); err != nil {
			return err
		}
	}
	p.markChecked(e, true)
	return nil
}

func isBatchCheckError(err error) bool {
	var httpErr httpStatusError
	if errors.As(err, &httpErr) && httpErr.status == http.StatusBadRequest {
		return true
	}
	return errors.Is(err, errInvalidResponse)
}

func (p *pool) checkSequential(ctx context.Context, e *endpoint, header http.Header, tags []string) error {
	res, err := p.probe(ctx, e, header, []byte(`{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}`))
	if err != nil {
		return err
	}
	defer res.Body.Close()
	var answer struct{ Result *hexutil.Uint64 }
	if json.NewDecoder(res.Body).Decode(&answer) != nil || answer.Result == nil {
		return fmt.Errorf("%s: no chain ID", e.name)
	}
	if uint64(*answer.Result) != p.chainID {
		p.mu.Lock()
		e.wrong = true
		p.mu.Unlock()
		return lasting{fmt.Errorf("%s: wrong chain", e.name)}
	}
	var safe uint64
	for _, tag := range tags {
		body := fmt.Appendf(nil, `{"jsonrpc":"2.0","id":1,"method":"eth_getBlockByNumber","params":[%q,false]}`, tag)
		res, err := p.probe(ctx, e, header, body)
		if err != nil {
			return err
		}
		var head struct{ Result *probeHeader }
		err = json.NewDecoder(res.Body).Decode(&head)
		res.Body.Close()
		if err != nil {
			return fmt.Errorf("%s: required %s header unavailable", e.name, tag)
		}
		if err := p.validateProbeHeader(e, tag, head.Result, &safe); err != nil {
			return err
		}
	}
	p.markChecked(e, false)
	return nil
}

func (p *pool) validateProbeHeader(e *endpoint, tag string, head *probeHeader, safe *uint64) error {
	if head == nil || head.Number == nil || head.Timestamp == nil || len(head.Hash) != 66 {
		return fmt.Errorf("%s: required %s header unavailable", e.name, tag)
	}
	if tag == "latest" && time.Since(time.Unix(int64(*head.Timestamp), 0)) > p.maxHeadAge {
		return fmt.Errorf("%s: stale latest head", e.name)
	}
	switch {
	case tag == "safe":
		*safe = uint64(*head.Number)
	// A node that names its latest block safe would confirm blocks that can still be undone.
	case tag == "latest" && p.confirmTag == "safe" && *safe >= uint64(*head.Number):
		return fmt.Errorf("%s: safe head not below latest", e.name)
	}
	return nil
}

func (p *pool) markChecked(e *endpoint, batched bool) {
	p.mu.Lock()
	now := time.Now()
	if !e.restUntil.After(now) {
		e.checked, e.checkedAt = true, now
		if batched {
			e.batchChecked = true
		}
	}
	p.mu.Unlock()
}

// probe sends one health check. A refusal or a missing block is a failed check: the endpoint can't serve the chain's head.
func (p *pool) probe(ctx context.Context, e *endpoint, header http.Header, body []byte) (*http.Response, error) {
	r, err := parseRequest(body)
	if err != nil {
		return nil, err
	}
	res, err := p.post(ctx, e, r, header, body)
	var size refusal
	if errors.As(err, &size) {
		size.res.Body.Close()
		return nil, fmt.Errorf("%s: health check refused", e.name)
	}
	return res, err
}

// measured keeps a moving average of the endpoint's answer time; one that sat unused starts again.
func (p *pool) measured(e *endpoint, took time.Duration) {
	p.mu.Lock()
	defer p.mu.Unlock()
	now := time.Now()
	if now.Sub(e.usedAt) > measureMemory {
		e.latency = took
	} else {
		e.latency = (4*e.latency + took) / 5
	}
	e.usedAt = now
}

func sleepUntil(ctx context.Context, at time.Time) error {
	d := time.Until(at)
	if d <= 0 {
		return nil
	}
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-t.C:
		return nil
	}
}
