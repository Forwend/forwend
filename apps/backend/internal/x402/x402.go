// Package x402 takes agent payments over HTTP 402 (x402 v2, scheme exact, EIP-3009 USDC). It checks a payment
// against Forwend's own requirements for the price, has the facilitator verify and settle it, and records it. The
// money goes from the agent's wallet to the profile wallet in one transfer; Forwend never holds it (D-129).
package x402

import (
	"errors"
	"fmt"
	"math/big"
	"regexp"
	"strconv"
)

// Version is the x402 protocol version Forwend speaks; MaxTimeoutSeconds is how long a payment's signature must
// stay valid, which the official client uses for validBefore.
const (
	Version           = 2
	Scheme            = "exact"
	MaxTimeoutSeconds = 60
)

// A price is in USD, 0.01 to 100 (D-129): below a cent the facilitator's fee passes the price, and a served
// response doesn't wait for the confirmed head.
var (
	MinPrice = big.NewRat(1, 100)
	MaxPrice = big.NewRat(100, 1)
)

var (
	ErrInvalid     = errors.New("invalid x402 request")
	ErrUnavailable = errors.New("x402 is unavailable")
	ErrUsed        = errors.New("this payment was already used")
	ErrNotFound    = errors.New("agent payment not found")
	ErrSettled     = errors.New("agent payment is settling, settled or failed")
	ErrConflict    = errors.New("idempotency key reused with another request")
)

// InvalidError is a payment the agent must sign again; Reason is the x402 error code it gets back.
type InvalidError struct{ Reason string }

func (e *InvalidError) Error() string { return e.Reason }

// Requirements is one way to pay, as x402's PaymentRequirements: an amount of a token on a network, to payTo.
type Requirements struct {
	Scheme            string `json:"scheme"`
	Network           string `json:"network"`
	Amount            string `json:"amount"`
	Asset             string `json:"asset"`
	PayTo             string `json:"payTo"`
	MaxTimeoutSeconds int    `json:"maxTimeoutSeconds"`
	Extra             Domain `json:"extra"`
}

// Domain is the token's EIP-712 domain name and version, which the agent's signature uses.
type Domain struct {
	Name    string `json:"name"`
	Version string `json:"version"`
}

// Resource is what the agent pays for, as the merchant's server describes it.
type Resource struct {
	URL         string `json:"url"`
	Description string `json:"description,omitempty"`
	MimeType    string `json:"mimeType,omitempty"`
}

// Payload is x402's PaymentPayload for scheme exact on EVM, as the PAYMENT-SIGNATURE header carries it.
type Payload struct {
	X402Version int      `json:"x402Version"`
	Accepted    accepted `json:"accepted"`
	Payload     struct {
		Signature     string        `json:"signature"`
		Authorization Authorization `json:"authorization"`
	} `json:"payload"`
}

// accepted is the requirements the agent chose; extra may carry more than the token's domain.
type accepted struct {
	Scheme            string         `json:"scheme"`
	Network           string         `json:"network"`
	Amount            string         `json:"amount"`
	Asset             string         `json:"asset"`
	PayTo             string         `json:"payTo"`
	MaxTimeoutSeconds int            `json:"maxTimeoutSeconds"`
	Extra             map[string]any `json:"extra"`
}

// Authorization is the EIP-3009 transferWithAuthorization the agent signed; numbers are decimal strings.
type Authorization struct {
	From        string `json:"from"`
	To          string `json:"to"`
	Value       string `json:"value"`
	ValidAfter  string `json:"validAfter"`
	ValidBefore string `json:"validBefore"`
	Nonce       string `json:"nonce"`
}

// SettleResponse is the facilitator's answer to settle, and what the PAYMENT-RESPONSE header carries.
type SettleResponse struct {
	Success     bool   `json:"success"`
	ErrorReason string `json:"errorReason,omitempty"`
	Payer       string `json:"payer,omitempty"`
	Transaction string `json:"transaction"`
	Network     string `json:"network"`
}

func Network(chainID uint64) string { return "eip155:" + strconv.FormatUint(chainID, 10) }

var priceText = regexp.MustCompile(`^[0-9]{1,3}(\.[0-9]{1,6})?$`)

func parsePrice(price string) (*big.Rat, error) {
	usd, ok := new(big.Rat).SetString(price)
	if !priceText.MatchString(price) || !ok || usd.Cmp(MinPrice) < 0 || usd.Cmp(MaxPrice) > 0 {
		return nil, fmt.Errorf("%w: price must be a USD amount from 0.01 to 100, such as 0.01", ErrInvalid)
	}
	return usd, nil
}

// units is usd in base units of a token with decimals places: 0.01 is 10000 for USDC.
func units(usd *big.Rat, decimals int) (*big.Int, error) {
	amount := new(big.Rat).Mul(usd, new(big.Rat).SetInt(new(big.Int).Exp(big.NewInt(10), big.NewInt(int64(decimals)), nil)))
	if !amount.IsInt() {
		return nil, fmt.Errorf("%w: price has more decimals than the token's %d", ErrInvalid, decimals)
	}
	return amount.Num(), nil
}
