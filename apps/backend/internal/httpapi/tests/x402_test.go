package tests

import (
	"context"
	"crypto/ecdsa"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/forwend/forwend/apps/backend/internal/httpapi"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
	"github.com/forwend/forwend/apps/backend/internal/x402"
	"github.com/forwend/forwend/apps/backend/internal/x402/x402test"
)

// x402Key turns on x402 for Base Sepolia USDC and makes a key for profile, bound to store when given.
func (e invoiceEnv) x402Key(t *testing.T, profile, store string) string {
	t.Helper()
	if _, err := e.pool.Exec(context.Background(), `UPDATE tokens SET eip3009_name = 'USDC', eip3009_version = '2'
		WHERE chain_id = 84532 AND contract = $1`, usdc); err != nil {
		t.Fatal(err)
	}
	body := `{"name": "Agent server", "scopes": ["invoices.read", "invoices.write"]}`
	if store != "" {
		body = `{"name": "Agent server", "storeId": "` + store + `", "scopes": ["invoices.read", "invoices.write"]}`
	}
	made := e.call(t, "POST", "/v1/profiles/"+profile+"/keys", "did:privy:alice", "", body)
	secret, _ := made.body["secret"].(string)
	if made.status != http.StatusCreated {
		t.Fatalf("key: %d %v", made.status, made.body)
	}
	return secret
}

func (e invoiceEnv) withKeyAndIdempotency(t *testing.T, path, key, idempotency, body string) reply {
	t.Helper()
	req, err := http.NewRequest("POST", e.srv.URL+path, strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Authorization", "Bearer "+key)
	req.Header.Set("Idempotency-Key", idempotency)
	return e.do(t, req)
}

// requirementsFor reads the one way to pay price, as a merchant's server does.
func requirementsFor(t *testing.T, e invoiceEnv, profile, key, price string) x402.Requirements {
	t.Helper()
	r := e.withKey(t, "GET", "/v1/profiles/"+profile+"/x402/requirements?price="+price, key, "")
	accepts, _ := r.body["accepts"].([]any)
	if r.status != http.StatusOK || r.body["x402Version"] != float64(2) || len(accepts) != 1 {
		t.Fatalf("requirements: %d %v", r.status, r.body)
	}
	raw, _ := json.Marshal(accepts[0])
	var req x402.Requirements
	if err := json.Unmarshal(raw, &req); err != nil {
		t.Fatal(err)
	}
	return req
}

func payBody(header, url string) string {
	return `{"paymentSignature": "` + header + `", "price": "0.01", "resource": {"url": "` + url +
		`", "description": "Today's weather"}}`
}

func TestAnAgentPaysOnceAndTheMerchantSeesIt(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	key := e.x402Key(t, e.aliceProfile, "")
	base := "/v1/profiles/" + e.aliceProfile + "/x402"

	req := requirementsFor(t, e, e.aliceProfile, key, "0.01")
	if req != (x402.Requirements{Scheme: "exact", Network: "eip155:84532", Amount: "10000",
		Asset: common.HexToAddress(usdc).Hex(), PayTo: common.HexToAddress(aliceWallet).Hex(), MaxTimeoutSeconds: 60,
		Extra: x402.Domain{Name: "USDC", Version: "2"}}) {
		t.Fatalf("requirements %+v", req)
	}
	if r := requirementsFor(t, e, e.aliceProfile, key, "0.001"); r.Amount != "1000" {
		t.Fatalf("0.001 USD: amount %s, want 1000", r.Amount)
	}
	for _, price := range []string{"0.0009", "101", "abc", ""} {
		if r := e.withKey(t, "GET", base+"/requirements?price="+price, key, ""); r.status != http.StatusUnprocessableEntity ||
			errorCode(r) != "invalid_value" {
			t.Fatalf("price %q: %d %v", price, r.status, r.body)
		}
	}

	agent, _ := crypto.GenerateKey()
	from := crypto.PubkeyToAddress(agent.PublicKey)
	auth := x402test.Authorization(t, from, req)
	header := x402test.Header(t, agent, req, auth)
	paid := e.withKeyAndIdempotency(t, base+"/payments", key, "request-1", payBody(header, "https://api.example/weather"))
	id, _ := paid.body["paymentId"].(string)
	if paid.status != http.StatusCreated || paid.body["status"] != "verified" ||
		paid.body["payer"] != strings.ToLower(from.Hex()) || paid.body["amount"] != "10000" || paid.body["txHash"] != nil {
		t.Fatalf("pay: %d %v", paid.status, paid.body)
	}
	// A lost answer's retry gets the same payment; the key with another request, or the signature again, is refused.
	if r := e.withKeyAndIdempotency(t, base+"/payments", key, "request-1", payBody(header, "https://api.example/weather")); r.status != http.StatusOK || r.body["paymentId"] != id {
		t.Fatalf("retry: %d %v", r.status, r.body)
	}
	if r := e.withKeyAndIdempotency(t, base+"/payments", key, "request-1", payBody(header, "https://api.example/other")); r.status != http.StatusConflict || errorCode(r) != "idempotency_conflict" {
		t.Fatalf("key reused: %d %v", r.status, r.body)
	}
	if r := e.withKeyAndIdempotency(t, base+"/payments", key, "request-2", payBody(header, "https://api.example/weather")); r.status != http.StatusConflict || errorCode(r) != "payment_used" {
		t.Fatalf("signature reused: %d %v", r.status, r.body)
	}

	settled := e.withKey(t, "POST", base+"/payments/"+id+"/settle", key, "")
	var response x402.SettleResponse
	raw, _ := base64.StdEncoding.DecodeString(settled.body["paymentResponse"].(string))
	if settled.status != http.StatusOK || settled.body["status"] != "settled" ||
		json.Unmarshal(raw, &response) != nil || response != (x402.SettleResponse{Success: true,
		Payer: strings.ToLower(from.Hex()), Transaction: "0x" + strings.Repeat("ab", 32), Network: "eip155:84532"}) {
		t.Fatalf("settle: %d %v %+v", settled.status, settled.body, response)
	}
	if r := e.withKey(t, "POST", base+"/payments/"+id+"/settle", key, ""); r.status != http.StatusOK ||
		r.body["status"] != "settled" || e.facilitator.Settled() != 1 {
		t.Fatalf("settle again: %d %v, facilitator settles %d", r.status, r.body, e.facilitator.Settled())
	}
	if r := e.withKey(t, "POST", base+"/payments/"+id+"/release", key, ""); r.status != http.StatusConflict ||
		errorCode(r) != "agent_payment_settled" {
		t.Fatalf("release after settle: %d %v", r.status, r.body)
	}

	list := e.call(t, "GET", base+"/payments", "did:privy:alice", "", "")
	items, _ := list.body["items"].([]any)
	if list.status != http.StatusOK || len(items) != 1 || items[0].(map[string]any)["paymentId"] != id ||
		items[0].(map[string]any)["resource"].(map[string]any)["url"] != "https://api.example/weather" {
		t.Fatalf("list: %d %v", list.status, list.body)
	}
	if r := e.call(t, "GET", base+"/payments", "did:privy:bob", "", ""); r.status != http.StatusForbidden {
		t.Fatalf("another user: %d %v", r.status, r.body)
	}
}

func TestATamperedOrFailedAgentPaymentServesNothing(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	key := e.x402Key(t, e.aliceProfile, "")
	base := "/v1/profiles/" + e.aliceProfile + "/x402"
	req := requirementsFor(t, e, e.aliceProfile, key, "0.01")
	agent, _ := crypto.GenerateKey()
	from := crypto.PubkeyToAddress(agent.PublicKey)
	pay := func(idempotency string, sign func(x402.Authorization) string) reply {
		return e.withKeyAndIdempotency(t, base+"/payments", key, idempotency,
			payBody(sign(x402test.Authorization(t, from, req)), "https://api.example/weather"))
	}
	signed := func(k *ecdsa.PrivateKey, r x402.Requirements) func(x402.Authorization) string {
		return func(a x402.Authorization) string { return x402test.Header(t, k, r, a) }
	}
	other, _ := crypto.GenerateKey()
	cheaper := req
	cheaper.Amount = "1"
	for name, c := range map[string]struct {
		sign   func(x402.Authorization) string
		reason string
	}{
		"signed by someone else": {signed(other, req), "invalid_exact_evm_payload_signature"},
		"a lower amount":         {signed(agent, cheaper), "no_matching_requirements"},
		"a lower value signed": {func(a x402.Authorization) string {
			a.Value = "9999"
			return x402test.Header(t, agent, req, a)
		}, "invalid_exact_evm_payload_authorization_value_mismatch"},
		"to another wallet": {func(a x402.Authorization) string {
			a.To = "0x9999999999999999999999999999999999999999"
			return x402test.Header(t, agent, req, a)
		}, "invalid_exact_evm_payload_recipient_mismatch"},
	} {
		if r := pay(name, c.sign); r.status != http.StatusUnprocessableEntity || errorCode(r) != "payment_invalid" ||
			r.body["error"].(map[string]any)["message"] != c.reason {
			t.Fatalf("%s: %d %v", name, r.status, r.body)
		}
	}

	// The merchant's handler failed: the payment is released and its signature can pay again.
	header := signed(agent, req)(x402test.Authorization(t, from, req))
	first := e.withKeyAndIdempotency(t, base+"/payments", key, "first", payBody(header, "https://api.example/weather"))
	if r := e.withKey(t, "POST", base+"/payments/"+first.body["paymentId"].(string)+"/release", key, ""); r.status != http.StatusNoContent {
		t.Fatalf("release: %d %v", r.status, r.body)
	}
	again := e.withKeyAndIdempotency(t, base+"/payments", key, "again", payBody(header, "https://api.example/weather"))
	if again.status != http.StatusCreated {
		t.Fatalf("pay after release: %d %v", again.status, again.body)
	}

	e.facilitator.Settle = &x402.SettleResponse{ErrorReason: "insufficient_funds", Network: "eip155:84532"}
	failed := e.withKey(t, "POST", base+"/payments/"+again.body["paymentId"].(string)+"/settle", key, "")
	raw, _ := base64.StdEncoding.DecodeString(failed.body["paymentResponse"].(string))
	var response x402.SettleResponse
	if failed.status != http.StatusOK || failed.body["status"] != "failed" || failed.body["failure"] != "insufficient_funds" ||
		json.Unmarshal(raw, &response) != nil || response.Success || response.ErrorReason != "insufficient_funds" {
		t.Fatalf("failed settle: %d %v %+v", failed.status, failed.body, response)
	}
	if r := e.call(t, "GET", base+"/payments", "did:privy:alice", "", ""); len(r.body["items"].([]any)) != 0 {
		t.Fatalf("a failed payment is listed: %v", r.body)
	}
}

func TestAgentPaymentsStayInTheirStoreAndTokens(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	const alice = "did:privy:alice"
	shop := e.merchant(t)
	if r := e.call(t, "PUT", "/v1/profiles/"+shop+"/stores/"+storeB, alice, "", `{"name": "Pro shop",
		"defaultExpiresIn": 3600}`); r.status != http.StatusNoContent {
		t.Fatalf("PUT store: %d %v", r.status, r.body)
	}
	stores := storeIDs(t, e, shop)
	first, second := e.x402Key(t, shop, stores[0]), e.x402Key(t, shop, stores[1])
	base := "/v1/profiles/" + shop + "/x402"
	req := requirementsFor(t, e, shop, first, "0.25")
	agent, _ := crypto.GenerateKey()
	header := x402test.Header(t, agent, req, x402test.Authorization(t, crypto.PubkeyToAddress(agent.PublicKey), req))
	paid := e.withKeyAndIdempotency(t, base+"/payments", first, "one", strings.Replace(payBody(header,
		"https://shop.example/report"), `"0.01"`, `"0.25"`, 1))
	id, _ := paid.body["paymentId"].(string)
	if paid.status != http.StatusCreated || paid.body["storeId"] != stores[0] {
		t.Fatalf("pay: %d %v", paid.status, paid.body)
	}
	if r := e.withKey(t, "POST", base+"/payments/"+id+"/settle", second, ""); r.status != http.StatusNotFound ||
		errorCode(r) != "agent_payment_not_found" {
		t.Fatalf("another store's key settles: %d %v", r.status, r.body)
	}
	if r := e.withKey(t, "POST", base+"/payments/"+id+"/settle", first, ""); r.status != http.StatusOK {
		t.Fatalf("settle: %d %v", r.status, r.body)
	}
	for k, want := range map[string]int{first: 1, second: 0} {
		if r := e.withKey(t, "GET", base+"/payments", k, ""); len(r.body["items"].([]any)) != want {
			t.Fatalf("list: %v, want %d", r.body, want)
		}
	}
	// A token the store turned off is no way to pay.
	if _, err := e.pool.Exec(context.Background(), `INSERT INTO store_tokens_off (store_id, chain_id, token_contract)
		VALUES ($1, 84532, $2)`, stores[1], usdc); err != nil {
		t.Fatal(err)
	}
	if r := e.withKey(t, "GET", base+"/requirements?price=0.01", second, ""); r.status != http.StatusOK ||
		len(r.body["accepts"].([]any)) != 0 {
		t.Fatalf("turned-off token: %d %v", r.status, r.body)
	}
}

func TestAgentPaymentsStayInTheirModeAndNeedAFacilitator(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	key := e.x402Key(t, e.aliceProfile, "")
	base := "/v1/profiles/" + e.aliceProfile + "/x402"
	req := requirementsFor(t, e, e.aliceProfile, key, "0.01")
	agent, _ := crypto.GenerateKey()
	header := x402test.Header(t, agent, req, x402test.Authorization(t, crypto.PubkeyToAddress(agent.PublicKey), req))
	paid := e.withKeyAndIdempotency(t, base+"/payments", key, "one", payBody(header, "https://api.example/weather"))
	id, _ := paid.body["paymentId"].(string)
	// A live payment is out of a test key's reach, as if it didn't exist.
	if _, err := e.pool.Exec(context.Background(), "UPDATE x402_payments SET livemode = true WHERE id = $1", id); err != nil {
		t.Fatal(err)
	}
	for _, action := range []string{"settle", "release"} {
		if r := e.withKey(t, "POST", base+"/payments/"+id+"/"+action, key, ""); r.status != http.StatusNotFound ||
			errorCode(r) != "agent_payment_not_found" {
			t.Fatalf("%s another mode's payment: %d %v", action, r.status, r.body)
		}
	}
	// As with invoices, a replay of another mode's payment is 409, and shows nothing of it.
	if r := e.withKeyAndIdempotency(t, base+"/payments", key, "one", payBody(header, "https://api.example/weather")); r.status != http.StatusConflict || r.body["paymentId"] != nil {
		t.Fatalf("replay into another mode: %d %v", r.status, r.body)
	}

	off := httptest.NewServer(httpapi.NewMux(e.pool, nil, nil, nil, nil, nil, webURL, 0, nil, true, invoice.Pricing{}, nil, nil))
	t.Cleanup(off.Close)
	for _, c := range []struct{ method, path, body string }{
		{"GET", base + "/requirements?price=0.01", ""},
		{"POST", base + "/payments/" + id + "/settle", ""},
	} {
		req, _ := http.NewRequest(c.method, off.URL+c.path, strings.NewReader(c.body))
		req.Header.Set("Authorization", "Bearer "+key)
		if r := e.do(t, req); r.status != http.StatusServiceUnavailable || errorCode(r) != "x402_unavailable" {
			t.Fatalf("%s %s without a facilitator: %d %v", c.method, c.path, r.status, r.body)
		}
	}
}

func TestAPayloadWithTwoAuthorizationsIsRefused(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	key := e.x402Key(t, e.aliceProfile, "")
	req := requirementsFor(t, e, e.aliceProfile, key, "0.01")
	agent, _ := crypto.GenerateKey()
	from := crypto.PubkeyToAddress(agent.PublicKey)
	raw, _ := base64.StdEncoding.DecodeString(x402test.Header(t, agent, req, x402test.Authorization(t, from, req)))
	// A second authorization under a key that differs only in case: Go reads the later one, a case-sensitive parser
	// the signed one. Forwend sends the facilitator what it read, so the signature doesn't match and nothing is reserved.
	other, _ := json.Marshal(x402test.Authorization(t, from, req))
	mixed := strings.Replace(string(raw), `"signature":`, `"Authorization":`+string(other)+`,"signature":`, 1)
	r := e.withKeyAndIdempotency(t, "/v1/profiles/"+e.aliceProfile+"/x402/payments", key, "mixed",
		payBody(base64.StdEncoding.EncodeToString([]byte(mixed)), "https://api.example/weather"))
	if r.status != http.StatusUnprocessableEntity || errorCode(r) != "payment_invalid" {
		t.Fatalf("a payload with two authorizations: %d %v", r.status, r.body)
	}
}
