package x402

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sync"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/outbound"
)

// maxAnswer bounds a facilitator's answer; supported, verify and settle answers are a few KiB.
const maxAnswer = 1 << 20

// supportedFor is how long the facilitator's network list is kept before it is read again.
const supportedFor = 10 * time.Minute

// SettleTimeout bounds one settle inside the api's 30-second WriteTimeout. CDP waits for the transfer to be mined
// before it answers.
const SettleTimeout = 25 * time.Second

// Facilitator verifies and settles payments: Coinbase's CDP facilitator in production (D-129).
type Facilitator struct {
	HTTP *http.Client
	URL  string
	key  *cdpKey // nil sends no Authorization

	mu        sync.Mutex
	networks  map[string]bool
	readUntil time.Time
}

// NewFacilitator refuses non-public addresses, as every client to a third party does; allowLoopback is for a test's
// fake. keyID and secret are a CDP API key, or both empty.
func NewFacilitator(rawURL, keyID, secret string, allowLoopback bool) (*Facilitator, error) {
	f := &Facilitator{HTTP: outbound.Client(allowLoopback), URL: rawURL}
	f.HTTP.Transport.(*http.Transport).ResponseHeaderTimeout = SettleTimeout
	f.HTTP.Timeout = SettleTimeout
	if keyID != "" {
		key, err := parseCDPKey(keyID, secret)
		if err != nil {
			return nil, err
		}
		f.key = key
	}
	return f, nil
}

// Supported is the networks the facilitator settles scheme exact on in x402 v2. Requests that find the list stale
// each read it; none waits for another's read.
func (f *Facilitator) Supported(ctx context.Context) (map[string]bool, error) {
	f.mu.Lock()
	networks, fresh := f.networks, time.Now().Before(f.readUntil)
	f.mu.Unlock()
	if fresh {
		return networks, nil
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	var answer struct {
		Kinds []struct {
			X402Version int    `json:"x402Version"`
			Scheme      string `json:"scheme"`
			Network     string `json:"network"`
		} `json:"kinds"`
	}
	if err := f.call(ctx, http.MethodGet, "/supported", nil, &answer); err != nil {
		return nil, err
	}
	networks = map[string]bool{}
	for _, k := range answer.Kinds {
		if k.X402Version == Version && k.Scheme == Scheme {
			networks[k.Network] = true
		}
	}
	f.mu.Lock()
	f.networks, f.readUntil = networks, time.Now().Add(supportedFor)
	f.mu.Unlock()
	return networks, nil
}

type request struct {
	X402Version  int             `json:"x402Version"`
	Payload      json.RawMessage `json:"paymentPayload"`
	Requirements Requirements    `json:"paymentRequirements"`
}

// verify answers nil for a valid payment and an *InvalidError for one the facilitator refuses.
func (f *Facilitator) verify(ctx context.Context, payload json.RawMessage, r Requirements) error {
	var answer struct {
		IsValid       *bool  `json:"isValid"`
		InvalidReason string `json:"invalidReason"`
	}
	if err := f.call(ctx, http.MethodPost, "/verify", request{Version, payload, r}, &answer); err != nil {
		return err
	}
	if answer.IsValid == nil {
		return fmt.Errorf("%w: the facilitator's verify answer has no isValid", ErrUnavailable)
	}
	if !*answer.IsValid {
		return &InvalidError{Reason: cmp.Or(answer.InvalidReason, "invalid_payment")}
	}
	return nil
}

// settle sends the transfer. A pending answer is not asked again: Forwend reads the outcome from the chain.
func (f *Facilitator) settle(ctx context.Context, payload json.RawMessage, r Requirements) (SettleResponse, error) {
	var answer SettleResponse
	if err := f.call(ctx, http.MethodPost, "/settle", request{Version, payload, r}, &answer); err != nil {
		return SettleResponse{}, err
	}
	if !answer.Success && answer.ErrorReason == "" {
		answer.ErrorReason = "unexpected_settle_error"
	}
	return answer, nil
}

// call reads a JSON answer. CDP answers a refused verify or settle with 400, and a pending settle with 500, in the
// same shape as a success, so any status with a JSON body that names isValid or success counts as an answer.
func (f *Facilitator) call(ctx context.Context, method, path string, body, answer any) error {
	var reader io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return err
		}
		reader = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, f.URL+path, reader)
	if err != nil {
		return fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if f.key != nil {
		u, _ := url.Parse(f.URL + path)
		token, err := f.key.token(method+" "+u.Host+u.Path, time.Now())
		if err != nil {
			return fmt.Errorf("%w: sign the CDP token: %v", ErrUnavailable, err)
		}
		req.Header.Set("Authorization", "Bearer "+token)
	}
	res, err := f.HTTP.Do(req)
	if err != nil {
		return fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, maxAnswer+1))
	if err != nil || len(raw) > maxAnswer {
		return fmt.Errorf("%w: answer unreadable or over %d bytes", ErrUnavailable, maxAnswer)
	}
	if res.StatusCode != http.StatusOK {
		var shape map[string]json.RawMessage
		if json.Unmarshal(raw, &shape) != nil || shape["isValid"] == nil && shape["success"] == nil {
			return fmt.Errorf("%w: facilitator %s answered %d", ErrUnavailable, path, res.StatusCode)
		}
	}
	if err := json.Unmarshal(raw, answer); err != nil {
		return fmt.Errorf("%w: facilitator %s answer: %v", ErrUnavailable, path, err)
	}
	return nil
}
