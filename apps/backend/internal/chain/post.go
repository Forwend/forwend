package chain

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"time"
)

// maxAnswer bounds one RPC answer, far above a 2,000-block eth_getLogs, so a hostile host can't exhaust memory.
const maxAnswer = 64 << 20

var errInvalidResponse = errors.New("invalid RPC response")

type httpStatusError struct {
	name   string
	status int
}

func (e httpStatusError) Error() string { return fmt.Sprintf("%s: HTTP %d", e.name, e.status) }

func (p *pool) post(ctx context.Context, e *endpoint, r request, header http.Header, body []byte) (*http.Response, error) {
	if e.sock != nil && r.calls > socketBatch {
		return nil, refusal{res: answer(http.StatusBadRequest,
			[]byte(`{"jsonrpc":"2.0","id":null,"error":{"code":-32005,"message":"batch too large"}}`)), batch: true}
	}
	if p.budget != nil {
		if err := p.budget.waitCost(ctx, e.budgetGroup, r.cost); err != nil {
			return nil, err
		}
	}
	ctx, cancel := context.WithTimeoutCause(ctx, p.timeout, errAttemptTimeout)
	defer cancel()
	began := time.Now()
	raw, status, answerHeader, err := p.exchange(ctx, e, header, body)
	if err != nil {
		return nil, err
	}
	took := time.Since(began)
	if len(raw) > maxAnswer {
		return nil, fmt.Errorf("%s: answer over %d bytes", e.name, maxAnswer)
	}
	// Parse and classify provider JSON once before discarding untrusted text; no raw error crosses this boundary.
	answers, isArray, ok := parseResponses(raw)
	flags := classifyResponses(answers, isArray, ok)
	// PublicNode refuses addressless eth_getLogs with -32701: try other endpoints before falling back to address chunks.
	if status != http.StatusTooManyRequests && status != http.StatusUnauthorized && r.blocks > 0 && r.addresses == 0 && flags.addressRequired {
		p.measured(e, took)
		return nil, refusal{res: answer(http.StatusBadRequest,
			fmt.Appendf(nil, `{"jsonrpc":"2.0","id":null,"error":{"code":-32602,"message":%q}}`, addressRequired)), addressless: true}
	}
	// PublicNode refuses more than 10 addresses with HTTP 403 over HTTPS: a refusal of this query, not of the endpoint.
	if status != http.StatusTooManyRequests && status != http.StatusUnauthorized && r.addresses > 1 && flags.addressLimit {
		p.measured(e, took)
		return nil, refusal{res: answer(http.StatusBadRequest,
			fmt.Appendf(nil, `{"jsonrpc":"2.0","id":null,"error":{"code":-32602,"message":%q}}`, tooManyAddresses)), addresses: true}
	}
	// Pruned/archive refusals can arrive with HTTP 403 or 400: missing history on this endpoint, not a dead endpoint.
	if (status == http.StatusForbidden || status == http.StatusBadRequest) && flags.missing {
		return nil, refusal{res: answer(http.StatusOK, missingBody(r)), missing: true}
	}
	statusBatchLimit := (status == http.StatusBadRequest || status == http.StatusForbidden ||
		status == http.StatusRequestEntityTooLarge || status == http.StatusInternalServerError) && flags.batchLimit
	// A batch can be refused whole by one error answer with no id; over WebSocket it comes with status 200.
	queryLimit := status/100 == 2 && r.batch && (flags.batchLimit || flags.tooLarge) ||
		statusBatchLimit ||
		(status == http.StatusBadRequest || status == http.StatusRequestEntityTooLarge) && flags.tooLarge
	if queryLimit {
		// A batch refused for its size, however the provider words it, is a batch limit, not a log range.
		isBatchLimit := flags.batchLimit || r.batch
		message := "log result size too large"
		if isBatchLimit {
			message = "batch too large"
		}
		if status/100 == 2 {
			status = http.StatusBadRequest
		}
		p.measured(e, took)
		return nil, refusal{res: answer(status, fmt.Appendf(nil, `{"jsonrpc":"2.0","id":null,"error":{"code":-32005,"message":%q}}`, message)),
			batch: isBatchLimit}
	}

	if status/100 != 2 {
		failure := httpStatusError{name: e.name, status: status}
		if status == 429 {
			return nil, retryAfter{failure, retryDelay(answerHeader.Get("Retry-After"))}
		}
		if status == 401 || status == 403 || status == 404 {
			return nil, lasting{failure}
		}
		return nil, failure
	}
	if flags.outage != "" {
		failure := fmt.Errorf("%s: %s", e.name, flags.outage)
		if flags.outage == notJSONRPC {
			return nil, lasting{failure}
		}
		return nil, failure
	}
	safe, hasMissing, hasRespTooLarge, err := validateResponses(raw, answers, isArray, r)
	if err != nil {
		return nil, lasting{fmt.Errorf("%s: %w", e.name, errInvalidResponse)}
	}
	res := answer(http.StatusOK, safe)
	if hasMissing {
		return nil, refusal{res: res, missing: true}
	}
	// Only answers count toward the answer time: a fast error must not make an endpoint look fast.
	p.measured(e, took)
	if r.blocks > 0 && hasRespTooLarge {
		return nil, refusal{res: res}
	}
	return res, nil
}

func (p *pool) exchange(ctx context.Context, e *endpoint, header http.Header, body []byte) ([]byte, int, http.Header, error) {
	if e.sock != nil {
		raw, status, answerHeader, err := e.sock.send(ctx, body)
		var lost socketLost
		if errors.As(err, &lost) {
			return nil, 0, nil, fmt.Errorf("%s: %s", e.name, lost.reason)
		}
		if err != nil {
			return nil, 0, nil, p.unanswered(e, err)
		}
		return raw, status, answerHeader, nil
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, e.url, bytes.NewReader(body))
	if err != nil {
		return nil, 0, nil, fmt.Errorf("%s: invalid URL", e.name)
	}
	req.Header = header.Clone()
	res, err := p.http.Do(req)
	if err != nil {
		return nil, 0, nil, p.unanswered(e, err)
	}
	raw, err := io.ReadAll(io.LimitReader(res.Body, maxAnswer+1))
	res.Body.Close()
	if err != nil {
		return nil, 0, nil, p.unanswered(e, err)
	}
	return raw, res.StatusCode, res.Header, nil
}

func answer(status int, body []byte) *http.Response {
	header := http.Header{}
	header.Set("Content-Type", "application/json")
	return &http.Response{StatusCode: status, Status: fmt.Sprintf("%d %s", status, http.StatusText(status)), Header: header,
		Body: io.NopCloser(bytes.NewReader(body)), ContentLength: int64(len(body))}
}

func missingBody(r request) []byte {
	one := func(id []byte) []byte {
		if len(id) == 0 {
			id = []byte("null")
		}
		return fmt.Appendf(nil, `{"jsonrpc":"2.0","id":%s,"error":{"code":-32602,"message":%q}}`, id, missing)
	}
	if !r.batch {
		var id []byte
		if len(r.ids) == 1 {
			id = r.ids[0]
		}
		return one(id)
	}
	var b bytes.Buffer
	b.WriteByte('[')
	for i, id := range r.ids {
		if i > 0 {
			b.WriteByte(',')
		}
		b.Write(one(id))
	}
	b.WriteByte(']')
	return b.Bytes()
}

type retryAfter struct {
	error
	delay time.Duration
}

func retryDelay(raw string) time.Duration {
	if seconds, err := strconv.ParseInt(raw, 10, 64); err == nil {
		if seconds < 0 {
			return 0
		}
		if seconds >= int64(restMax/time.Second) {
			return restMax
		}
		return time.Duration(seconds) * time.Second
	}
	if at, err := http.ParseTime(raw); err == nil {
		return min(restMax, max(0, time.Until(at)))
	}
	return 0
}

// lasting is a failure that doesn't heal in seconds: its endpoint rests restMax at once.
type lasting struct{ error }

// Network errors may contain the entire URL or reflected credentials; return only a safe category.
func (p *pool) unanswered(e *endpoint, err error) error {
	if errors.Is(err, context.DeadlineExceeded) {
		return hostDown{fmt.Errorf("%s: timeout: %w", e.name, context.DeadlineExceeded)}
	}
	return hostDown{fmt.Errorf("%s: connection failed", e.name)}
}

// hostDown is a request its host didn't answer (timeout, refused or broken connection): the host's endpoints rest.
type hostDown struct{ error }

func (h hostDown) Unwrap() error { return h.error }
