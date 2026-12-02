package x402

import (
	"encoding/base64"
	"errors"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestPriceIsATenthOfACentToAHundredDollarsInTheTokensUnits(t *testing.T) {
	for price, want := range map[string]string{"0.001": "1000", "0.01": "10000", "1": "1000000", "100": "100000000",
		"0.123456": "123456", "0.0009": "", "100.01": "", "1e2": "", "-1": "", "0.1234567": "", " 1": "", "": "", "1,5": ""} {
		usd, err := parsePrice(price)
		var got string
		if err == nil {
			n, uerr := units(usd, 6)
			got, err = n.String(), uerr
		}
		if got != want || (want == "") != errors.Is(err, ErrInvalid) {
			t.Fatalf("price %q: %q %v, want %q", price, got, err, want)
		}
	}
	usd, _ := parsePrice("0.123456")
	if _, err := units(usd, 2); !errors.Is(err, ErrInvalid) {
		t.Fatalf("more decimals than the token: %v", err)
	}
}

func TestAPaymentMatchesOnlyTheOptionItSigned(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	base := option{chainID: 84532, Requirements: Requirements{Scheme: Scheme, Network: "eip155:84532", Amount: "10000",
		Asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e", PayTo: "0x00000000000000000000000000000000000000Aa",
		MaxTimeoutSeconds: MaxTimeoutSeconds, Extra: Domain{Name: "USDC", Version: "2"}}}
	arbitrum := base
	arbitrum.chainID, arbitrum.Network = 42161, "eip155:42161"
	signed := func(edit func(*Payload)) Payload {
		var p Payload
		p.Accepted = accepted{Scheme: base.Scheme, Network: base.Network, Amount: base.Amount, Asset: base.Asset,
			PayTo: base.PayTo, MaxTimeoutSeconds: base.MaxTimeoutSeconds,
			Extra: map[string]any{"name": "USDC", "version": "2", "assetTransferMethod": "eip3009"}}
		p.Payload.Authorization = Authorization{To: "0x00000000000000000000000000000000000000aa", Value: "10000",
			ValidAfter: "0", ValidBefore: strconv.FormatInt(now.Unix()+60, 10)}
		if edit != nil {
			edit(&p)
		}
		return p
	}
	for name, c := range map[string]struct {
		edit   func(*Payload)
		reason string
	}{
		"the option, extra carrying more": {nil, ""},
		"another network":                 {func(p *Payload) { p.Accepted.Network = "eip155:1" }, "no_matching_requirements"},
		"a lower amount":                  {func(p *Payload) { p.Accepted.Amount = "1" }, "no_matching_requirements"},
		"another payTo":                   {func(p *Payload) { p.Accepted.PayTo = "0x00000000000000000000000000000000000000bb" }, "no_matching_requirements"},
		"another token domain":            {func(p *Payload) { p.Accepted.Extra["name"] = "USD Coin" }, "no_matching_requirements"},
		"another token":                   {func(p *Payload) { p.Accepted.Asset = "0x00000000000000000000000000000000000000cc" }, "no_matching_requirements"},
		"pays someone else":               {func(p *Payload) { p.Payload.Authorization.To = "0x00000000000000000000000000000000000000bb" }, "invalid_exact_evm_payload_recipient_mismatch"},
		"signs a lower value":             {func(p *Payload) { p.Payload.Authorization.Value = "9999" }, "invalid_exact_evm_payload_authorization_value_mismatch"},
		"not valid yet":                   {func(p *Payload) { p.Payload.Authorization.ValidAfter = strconv.FormatInt(now.Unix()+1, 10) }, "invalid_exact_evm_payload_authorization_valid_after"},
		"too little time left to settle":  {func(p *Payload) { p.Payload.Authorization.ValidBefore = strconv.FormatInt(now.Unix()+5, 10) }, "invalid_exact_evm_payload_authorization_valid_before"},
		"valid for far too long":          {func(p *Payload) { p.Payload.Authorization.ValidBefore = strconv.FormatInt(now.Unix()+121, 10) }, "invalid_exact_evm_payload_authorization_valid_before"},
	} {
		o, err := match([]option{arbitrum, base}, signed(c.edit), now)
		var invalid *InvalidError
		if c.reason == "" && (err != nil || o.chainID != 84532) || c.reason != "" && (!errors.As(err, &invalid) || invalid.Reason != c.reason) {
			t.Fatalf("%s: %+v %v, want %q", name, o.Requirements, err, c.reason)
		}
	}
}

func TestDecodeRefusesAnythingButAV2ExactPayload(t *testing.T) {
	good := `{"x402Version":2,"accepted":{},"payload":{"signature":"0x` + strings.Repeat("ab", 65) + `","authorization":{` +
		`"from":"0x` + strings.Repeat("11", 20) + `","to":"0x` + strings.Repeat("22", 20) + `","value":"10000","validAfter":"0",` +
		`"validBefore":"1800000060","nonce":"0x` + strings.Repeat("33", 32) + `"}}}`
	if p, err := decode(base64.StdEncoding.EncodeToString([]byte(good))); err != nil || p.Payload.Authorization.Value != "10000" {
		t.Fatalf("good payload: %v", err)
	}
	for name, header := range map[string]string{
		"not base64": "%%%", "not JSON": base64.StdEncoding.EncodeToString([]byte("payment")),
		"version 1":    base64.StdEncoding.EncodeToString([]byte(`{"x402Version":1}`)),
		"short nonce":  base64.StdEncoding.EncodeToString([]byte(strings.Replace(good, strings.Repeat("33", 32), "33", 1))),
		"value in hex": base64.StdEncoding.EncodeToString([]byte(strings.Replace(good, `"10000"`, `"0x2710"`, 1))),
		"no signature": base64.StdEncoding.EncodeToString([]byte(strings.Replace(good, "0x"+strings.Repeat("ab", 65), "", 1))),
		"over 16 KiB":  strings.Repeat("A", 16388),
	} {
		var invalid *InvalidError
		if _, err := decode(header); !errors.As(err, &invalid) {
			t.Fatalf("%s: %v", name, err)
		}
	}
}
