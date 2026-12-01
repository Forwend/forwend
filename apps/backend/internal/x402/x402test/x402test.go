// Package x402test signs agent payments as the official x402 client does, and fakes a facilitator that checks them.
package x402test

import (
	"crypto/ecdsa"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"math/big"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/math"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/ethereum/go-ethereum/signer/core/apitypes"
	"github.com/forwend/forwend/apps/backend/internal/x402"
)

// Authorization is an EIP-3009 authorization of r's amount to r's payTo, valid from now for r's timeout.
func Authorization(t testing.TB, from common.Address, r x402.Requirements) x402.Authorization {
	t.Helper()
	nonce := make([]byte, 32)
	if _, err := rand.Read(nonce); err != nil {
		t.Fatal(err)
	}
	return x402.Authorization{From: from.Hex(), To: r.PayTo, Value: r.Amount, ValidAfter: "0",
		ValidBefore: strconv.FormatInt(time.Now().Unix()+int64(r.MaxTimeoutSeconds), 10), Nonce: "0x" + hex.EncodeToString(nonce)}
}

// Header is the PAYMENT-SIGNATURE value for a signed with key, choosing r.
func Header(t testing.TB, key *ecdsa.PrivateKey, r x402.Requirements, a x402.Authorization) string {
	t.Helper()
	hash, err := digest(r, a)
	if err != nil {
		t.Fatal(err)
	}
	sig, err := crypto.Sign(hash, key)
	if err != nil {
		t.Fatal(err)
	}
	sig[64] += 27
	payload, err := json.Marshal(map[string]any{"x402Version": x402.Version, "accepted": r,
		"payload": map[string]any{"signature": "0x" + hex.EncodeToString(sig), "authorization": a}})
	if err != nil {
		t.Fatal(err)
	}
	return base64.StdEncoding.EncodeToString(payload)
}

// digest is the EIP-712 hash of a on r's token, which transferWithAuthorization checks.
func digest(r x402.Requirements, a x402.Authorization) ([]byte, error) {
	chainID, err := strconv.ParseInt(strings.TrimPrefix(r.Network, "eip155:"), 10, 64)
	if err != nil {
		return nil, err
	}
	number := func(s string) *math.HexOrDecimal256 {
		n, _ := new(big.Int).SetString(s, 10)
		return (*math.HexOrDecimal256)(n)
	}
	data := apitypes.TypedData{
		Types: apitypes.Types{
			"EIP712Domain": {{Name: "name", Type: "string"}, {Name: "version", Type: "string"},
				{Name: "chainId", Type: "uint256"}, {Name: "verifyingContract", Type: "address"}},
			"TransferWithAuthorization": {{Name: "from", Type: "address"}, {Name: "to", Type: "address"},
				{Name: "value", Type: "uint256"}, {Name: "validAfter", Type: "uint256"},
				{Name: "validBefore", Type: "uint256"}, {Name: "nonce", Type: "bytes32"}},
		},
		PrimaryType: "TransferWithAuthorization",
		Domain: apitypes.TypedDataDomain{Name: r.Extra.Name, Version: r.Extra.Version,
			ChainId: math.NewHexOrDecimal256(chainID), VerifyingContract: r.Asset},
		Message: apitypes.TypedDataMessage{"from": a.From, "to": a.To, "value": number(a.Value),
			"validAfter": number(a.ValidAfter), "validBefore": number(a.ValidBefore), "nonce": a.Nonce},
	}
	hash, _, err := apitypes.TypedDataAndHash(data)
	return hash, err
}

// Facilitator is a fake facilitator on loopback: verify recovers the signer, settle answers Settle or a success.
type Facilitator struct {
	URL      string
	Networks []string

	mu      sync.Mutex
	Settle  *x402.SettleResponse // nil settles every payment
	Settles int
	Auth    []string // each request's Authorization header
	// OnSettle, when set, answers settle in place of Settle, with its status and body; nil body sends none.
	OnSettle func(a x402.Authorization, signature string) (int, *x402.SettleResponse)
}

func NewFacilitator(t testing.TB, networks ...string) *Facilitator {
	f := &Facilitator{Networks: networks}
	srv := httptest.NewServer(http.HandlerFunc(f.serve))
	t.Cleanup(srv.Close)
	f.URL = srv.URL
	return f
}

// serve holds the lock only to record the call, so a hook may wait while the test reads Settled.
func (f *Facilitator) serve(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	f.Auth = append(f.Auth, r.Header.Get("Authorization"))
	onSettle, settle := f.OnSettle, f.Settle
	if r.URL.Path == "/settle" {
		f.Settles++
	}
	f.mu.Unlock()
	w.Header().Set("Content-Type", "application/json")
	if r.URL.Path == "/supported" {
		var kinds []map[string]any
		for _, n := range f.Networks {
			kinds = append(kinds, map[string]any{"x402Version": 2, "scheme": "exact", "network": n})
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"kinds": kinds})
		return
	}
	var req struct {
		Payload struct {
			Payload struct {
				Signature     string
				Authorization x402.Authorization
			}
		} `json:"paymentPayload"`
		Requirements x402.Requirements `json:"paymentRequirements"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	a := req.Payload.Payload.Authorization
	valid := signer(req.Requirements, a, req.Payload.Payload.Signature) == strings.ToLower(a.From)
	switch r.URL.Path {
	case "/verify":
		if !valid {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]any{"isValid": false, "invalidReason": "invalid_exact_evm_payload_signature"})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"isValid": true, "payer": a.From})
	case "/settle":
		if onSettle != nil {
			status, body := onSettle(a, req.Payload.Payload.Signature)
			w.WriteHeader(status)
			if body != nil {
				_ = json.NewEncoder(w).Encode(body)
			}
			return
		}
		answer := x402.SettleResponse{Success: valid, Payer: a.From, Network: req.Requirements.Network,
			Transaction: "0x" + strings.Repeat("ab", 32)}
		if settle != nil {
			answer = *settle
		}
		if !answer.Success {
			w.WriteHeader(http.StatusBadRequest)
		}
		_ = json.NewEncoder(w).Encode(answer)
	default:
		http.NotFound(w, r)
	}
}

func signer(r x402.Requirements, a x402.Authorization, signature string) string {
	hash, err := digest(r, a)
	sig, _ := hex.DecodeString(strings.TrimPrefix(signature, "0x"))
	if err != nil || len(sig) != 65 {
		return ""
	}
	sig[64] -= 27
	key, err := crypto.SigToPub(hash, sig)
	if err != nil {
		return ""
	}
	return strings.ToLower(crypto.PubkeyToAddress(*key).Hex())
}

// Settled is how many settles the fake answered.
func (f *Facilitator) Settled() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.Settles
}
