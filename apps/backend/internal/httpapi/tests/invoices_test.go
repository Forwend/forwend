package tests

import (
	"context"
	"crypto/ecdsa"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"maps"
	"math/big"
	"net/http"
	"net/http/httptest"
	"reflect"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/address"
	"github.com/forwend/forwend/apps/backend/internal/database"
	"github.com/forwend/forwend/apps/backend/internal/database/databasetest"
	"github.com/forwend/forwend/apps/backend/internal/email"
	"github.com/forwend/forwend/apps/backend/internal/httpapi"
	"github.com/forwend/forwend/apps/backend/internal/intents"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
	"github.com/forwend/forwend/apps/backend/internal/notify"
	"github.com/forwend/forwend/apps/backend/internal/privy"
	"github.com/forwend/forwend/apps/backend/internal/privy/privytest"
	"github.com/forwend/forwend/apps/backend/internal/reauth"
	"github.com/forwend/forwend/apps/backend/internal/send"
	"github.com/forwend/forwend/apps/backend/internal/x402"
	"github.com/forwend/forwend/apps/backend/internal/x402/x402test"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	usdc        = "0x036cbd53842c5426634e7929541ec2318f3dcf7e"
	aliceWallet = "0x1111111111111111111111111111111111111111"
	uint256Max  = "115792089237316195423570985008687907853269984665640564039457584007913129639935"
	webURL      = "https://forwend.test"
)

type invoiceEnv struct {
	srv          *httptest.Server
	pool         *pgxpool.Pool
	wallets      *privytest.Fake
	privyKey     *ecdsa.PrivateKey
	aliceProfile string // has an EVM wallet
	walletless   string // Alice's second profile, without a wallet
	bobProfile   string
	codes        *codeMailbox
	facilitator  *x402test.Facilitator // settles x402 payments on Base Sepolia
}

type codeMailbox struct {
	sync.Mutex
	sent   []email.Message
	down   bool                                         // Resend refuses every email
	during func(ctx context.Context, msg email.Message) // runs while an email is on its way
}

func (m *codeMailbox) Send(ctx context.Context, msg email.Message) error {
	m.Lock()
	during := m.during
	m.Unlock()
	if during != nil {
		during(ctx, msg)
	}
	// Like Resend's client: a request whose caller gave up fails.
	if err := ctx.Err(); err != nil {
		return err
	}
	m.Lock()
	defer m.Unlock()
	if m.down {
		return errors.New("resend: status 503")
	}
	m.sent = append(m.sent, msg)
	return nil
}

func (m *codeMailbox) count() int {
	m.Lock()
	defer m.Unlock()
	return len(m.sent)
}

func (m *codeMailbox) last(address string) string {
	m.Lock()
	defer m.Unlock()
	for i := len(m.sent) - 1; i >= 0; i-- {
		if m.sent[i].To == address {
			return strings.TrimPrefix(m.sent[i].Subject, "Your Forwend code: ")
		}
	}
	return ""
}

// invoiceAPI: wallet balances read 2500000 at block 100, and Base Sepolia has enabled USDC and a disabled token.
func invoiceAPI(t *testing.T) invoiceEnv {
	t.Helper()
	return invoiceAPIWith(t, 0, webhookKey)
}

func invoiceAPIWith(t *testing.T, userBurst int, webhookKey []byte) invoiceEnv {
	t.Helper()
	return invoiceAPIChains(t, userBurst, webhookKey, nil)
}

func invoiceAPIChains(t *testing.T, userBurst int, webhookKey []byte, clients send.Clients) invoiceEnv {
	t.Helper()
	return invoiceAPIPriced(t, userBurst, webhookKey, clients, invoice.Pricing{})
}

func invoiceAPIPriced(t *testing.T, userBurst int, webhookKey []byte, clients send.Clients,
	pricing invoice.Pricing) invoiceEnv {
	t.Helper()
	return invoiceAPICrossChain(t, userBurst, webhookKey, clients, pricing, nil)
}

func invoiceAPICrossChain(t *testing.T, userBurst int, webhookKey []byte, clients send.Clients,
	pricing invoice.Pricing, crossChain *intents.Client) invoiceEnv {
	t.Helper()
	ctx := context.Background()
	verifier, privyKey := testVerifier(t)
	url := databasetest.Migrated(t, database.Migrate)
	pool, err := database.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	e := invoiceEnv{pool: pool, privyKey: privyKey, wallets: privytest.New(t)}
	e.wallets.PasskeySignIn = signedInAt.Unix()
	err = pool.QueryRow(ctx, `
		WITH c AS (INSERT INTO chains (chain_id, chain_family, name, enabled) VALUES (84532, 'evm', 'base-sepolia', true) ON CONFLICT (chain_id) DO UPDATE SET enabled = true
		            RETURNING chain_id),
		     cur AS (INSERT INTO chain_cursors (chain_id, last_scanned_block, last_finalized_block) SELECT chain_id, 0, 0 FROM c),
		     t1 AS (INSERT INTO tokens (chain_id, chain_family, contract, symbol, decimals, enabled, fee_asset)
		            VALUES (84532, 'evm', $1, 'USDC', 6, true, 'usdc')),
		     t2 AS (INSERT INTO tokens (chain_id, chain_family, contract, symbol, decimals, enabled)
		            VALUES (84532, 'evm', '0x2222222222222222222222222222222222222222', 'OLD', 6, false)),
		     a AS (INSERT INTO users (privy_user_id) VALUES ('did:privy:alice') RETURNING id),
		     b AS (INSERT INTO users (privy_user_id) VALUES ('did:privy:bob') RETURNING id),
		     ap AS (INSERT INTO profiles (user_id, kind) SELECT id, 'freelancer' FROM a RETURNING id),
		     aw AS (INSERT INTO profile_wallets (profile_id, provider, provider_wallet_id, chain_family, address)
		            SELECT id, 'privy', 'fixture-wallet', 'evm', $2 FROM ap),
		     -- A business invoice needs the issuer's details (R-92); they are billingBody's.
		     ab AS (INSERT INTO profile_billing_details (profile_id, name, address, country, tax_id, contact_email)
		            SELECT id, 'Alice Design GmbH', e'Hauptstr. 1\n10115 Berlin', 'DE', 'DE123456789',
		                   'billing@alice.example' FROM ap),
		     a2 AS (INSERT INTO profiles (user_id, kind) SELECT id, 'merchant' FROM a RETURNING id),
		     bp AS (INSERT INTO profiles (user_id, kind) SELECT id, 'personal' FROM b RETURNING id)
		SELECT (SELECT id::text FROM ap), (SELECT id::text FROM a2), (SELECT id::text FROM bp)`,
		usdc, aliceWallet).Scan(&e.aliceProfile, &e.walletless, &e.bobProfile)
	if err != nil {
		t.Fatal(err)
	}
	users := privy.NewClient(privytest.AppID, privytest.AppSecret, e.wallets.URL)
	e.codes = &codeMailbox{}
	codes := reauth.NewService(pool, e.codes, func(code string) (email.Message, error) {
		return notify.CodeMessage(notify.Site{WebURL: webURL}, code, reauth.CodeTTL)
	}, 0)
	e.facilitator = x402test.NewFacilitator(t, x402.Network(84532))
	facilitator, err := x402.NewFacilitator(e.facilitator.URL, "", "", true)
	if err != nil {
		t.Fatal(err)
	}
	e.srv = httptest.NewServer(httpapi.NewMux(pool, verifier, users,
		func(context.Context, uint64, string, string) (*big.Int, uint64, error) {
			return big.NewInt(2500000), 100, nil
		}, clients, codes, webURL, userBurst, webhookKey, true, pricing, crossChain, facilitator))
	t.Cleanup(e.srv.Close)
	return e
}

type reply struct {
	status int
	body   map[string]any
	raw    string // a CSV, PDF or PNG body
}

func (e invoiceEnv) post(t *testing.T, user, profile, key, body string) reply {
	t.Helper()
	req, err := http.NewRequest(http.MethodPost, e.srv.URL+"/v1/profiles/"+profile+"/invoices", strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	if user != "" {
		req.Header.Set("Authorization", "Bearer "+signES256(t, e.privyKey, claims(user)))
	}
	if key != "" {
		req.Header.Set("Idempotency-Key", key)
	}
	return e.do(t, req)
}

func (e invoiceEnv) get(t *testing.T, id string) reply {
	t.Helper()
	req, err := http.NewRequest(http.MethodGet, e.srv.URL+"/v1/invoices/"+e.link(t, id), nil)
	if err != nil {
		t.Fatal(err)
	}
	return e.do(t, req)
}

// aliceInvoice is Alice's read of her own invoice, as the owner's detail page loads it.
func (e invoiceEnv) aliceInvoice(t *testing.T, id string) reply {
	t.Helper()
	return e.call(t, "GET", "/v1/profiles/"+e.aliceProfile+"/invoices/"+id, "did:privy:alice", "", "")
}

// link returns the invoice's pay token, or the id itself when it has none.
func (e invoiceEnv) link(t *testing.T, id string) string {
	t.Helper()
	var token *string
	err := e.pool.QueryRow(context.Background(), "SELECT pay_token FROM invoices WHERE id = $1", strings.ToLower(id)).
		Scan(&token)
	if err != nil || token == nil {
		return id
	}
	return *token
}

func (e invoiceEnv) do(t *testing.T, req *http.Request) reply {
	t.Helper()
	res, err := e.srv.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(res.Body)
	if err != nil {
		t.Fatal(err)
	}
	r := reply{status: res.StatusCode}
	if res.StatusCode == http.StatusNoContent && len(raw) == 0 {
		return r
	}
	if ct := res.Header.Get("Content-Type"); strings.HasPrefix(ct, "text/csv") || ct == "application/pdf" ||
		ct == "image/png" {
		r.raw = string(raw)
		return r
	}
	if err := json.Unmarshal(raw, &r.body); err != nil {
		t.Fatalf("status %d, body not JSON: %s", res.StatusCode, raw)
	}
	return r
}

func errorCode(r reply) string {
	e, _ := r.body["error"].(map[string]any)
	code, _ := e["code"].(string)
	return code
}

const basicBody = `{"chainId": 84532, "token": "` + usdc + `", "amount": "5000000"}`

func TestCreateInvoice(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	before := time.Now().UTC().Truncate(time.Second)
	r := e.post(t, "did:privy:alice", e.aliceProfile, "key-1", basicBody)
	if r.status != http.StatusCreated {
		t.Fatalf("got %d %v", r.status, r.body)
	}
	b := r.body
	if !regexp.MustCompile(`^0x[0-9a-f]{64}$`).MatchString(b["invoiceId"].(string)) {
		t.Fatalf("invoiceId %v is not 32 bytes of hex", b["invoiceId"])
	}
	if b["amount"] != "5000000" || b["token"] != usdc || b["chainId"] != float64(84532) {
		t.Fatalf("terms %v", b)
	}
	if b["networkFee"] != "0" || b["platformFee"] != "0" || b["feesPaidBy"] != "owner" {
		t.Fatalf("fees %v %v %v", b["networkFee"], b["platformFee"], b["feesPaidBy"])
	}
	if b["paymentStatus"] != "open" || b["settlementStatus"] != "none" {
		t.Fatalf("statuses %v", b)
	}
	if b["number"] != float64(1) || b["title"] != nil || b["note"] != nil || b["dueDate"] != nil || b["supplyDate"] != nil ||
		b["reference"] != nil || b["agreedValue"] != nil || b["senderName"] != nil ||
		!reflect.DeepEqual(b["client"], map[string]any{"name": nil, "email": nil, "address": nil, "country": nil, "taxId": nil}) {
		t.Fatalf("number and details %v", b)
	}
	// The owner's answer leaves the pay page's terms to the pay page's read.
	for _, k := range []string{"recipient", "factory", "receiveAddress", "settleDeadline", "purpose", "netAmount",
		"refundStatus", "settlementTxHash", "brand", "updates"} {
		if _, ok := b[k]; ok {
			t.Fatalf("the owner's answer has %s: %v", k, b)
		}
	}

	got := e.get(t, b["invoiceId"].(string))
	if got.status != http.StatusOK {
		t.Fatalf("GET: %d %v", got.status, got.body)
	}
	p := got.body
	if p["recipient"] != aliceWallet {
		t.Fatalf("recipient %v", p["recipient"])
	}
	expiresAt, _ := time.Parse(time.RFC3339, b["expiresAt"].(string))
	settleDeadline, _ := time.Parse(time.RFC3339, p["settleDeadline"].(string))
	if d := expiresAt.Sub(before); d < time.Hour || d > time.Hour+5*time.Second {
		t.Fatalf("expiresAt %v is not now + 1h", expiresAt)
	}
	if settleDeadline.Sub(expiresAt) != 7*24*time.Hour {
		t.Fatalf("settleDeadline %v is not expiresAt + 7 days", settleDeadline)
	}

	var id, recipient, token, amount string
	var chainID, exp, deadline uint64
	err := e.pool.QueryRow(context.Background(), `SELECT id, recipient_address, token_contract, amount::text, chain_id,
		expires_at, settle_deadline FROM invoices`).Scan(&id, &recipient, &token, &amount, &chainID, &exp, &deadline)
	if err != nil {
		t.Fatal(err)
	}
	n, _ := new(big.Int).SetString(amount, 10)
	receiver, err := address.Receive(address.Terms{InvoiceID: [32]byte(unhex(t, id)), Recipient: [20]byte(unhex(t, recipient)),
		Token: [20]byte(unhex(t, token)), Amount: n, ExpiresAt: exp, SettleDeadline: deadline, IntendedChainID: chainID})
	if err != nil {
		t.Fatal(err)
	}
	if got := "0x" + hex.EncodeToString(receiver[:]); got != p["receiveAddress"] {
		t.Fatalf("receiveAddress %v, stored terms compute %s", p["receiveAddress"], got)
	}
	if p["factory"] != "0x"+hex.EncodeToString(address.Factory[:]) {
		t.Fatalf("factory %v", p["factory"])
	}
	// Both reads agree on every key they share; each page gets its own parts of the options, deposits and the rest.
	shaped := map[string]bool{"options": true, "deposits": true, "issuer": true, "depositSummary": true,
		"replacedBy": true, "crossChain": true}
	for k, v := range b {
		if pv, ok := p[k]; ok && !shaped[k] && !reflect.DeepEqual(pv, v) {
			t.Fatalf("GET %s = %v, POST gave %v", k, pv, v)
		}
	}
	for _, k := range []string{"client", "payToken", "supplyDate", "settledAt", "canceledAt", "netAmount", "purpose",
		"refundStatus", "settlementTxHash"} {
		if _, ok := p[k]; ok {
			t.Fatalf("the public GET shows %s: %v", k, p)
		}
	}
}

// The due date sits far ahead so the invoice is never overdue when the tests run.
const detailsBody = `{"chainId": 84532, "token": "` + usdc + `", "amount": "5000000", "title": "Logo design",
	"note": "Thanks!\nPay within 14 days.", "dueDate": "2099-11-01", "supplyDate": "2026-10-31",
	"reference": "PO-4500012345", "agreedValue": {"currency": "EUR", "amount": "1000.5", "date": "2026-10-01"},
	"senderName": "Alice Design", "client": {"name": "Bob Ltd", "email": "bob@example.com", "address": "Main St 1\nBerlin", "country": "DE",
	"taxId": "DE999999999"}}`

func TestCreateInvoiceStoresDetails(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	r := e.post(t, "did:privy:alice", e.aliceProfile, "key-1", detailsBody)
	if r.status != http.StatusCreated {
		t.Fatalf("got %d %v", r.status, r.body)
	}
	want := map[string]any{"number": float64(1), "title": "Logo design", "note": "Thanks!\nPay within 14 days.",
		"dueDate": "2099-11-01", "supplyDate": "2026-10-31", "reference": "PO-4500012345", "senderName": "Alice Design",
		"agreedValue": map[string]any{"currency": "EUR", "amount": "100050", "decimals": float64(2), "date": "2026-10-01"},
		"client": map[string]any{"name": "Bob Ltd", "email": "bob@example.com", "address": "Main St 1\nBerlin",
			"country": "DE", "taxId": "DE999999999"}}
	for k, v := range want {
		if !reflect.DeepEqual(r.body[k], v) {
			t.Fatalf("%s = %v, want %v", k, r.body[k], v)
		}
	}
	again := e.post(t, "did:privy:alice", e.aliceProfile, "key-1", strings.Replace(detailsBody, `"1000.5"`, `"1000.50"`, 1))
	if again.status != http.StatusOK || again.body["invoiceId"] != r.body["invoiceId"] || again.body["number"] != float64(1) {
		t.Fatalf("same key and body: %d %v", again.status, again.body)
	}
	for _, edit := range [][2]string{{"Logo", "Icon"}, {"Alice Design", "Alice"}, {`"DE"`, `"FR"`}, {"DE999999999", "DE1"},
		{"2026-10-31", "2026-10-30"}, {"PO-4500012345", "PO-1"}, {`"EUR"`, `"GBP"`}} {
		other := e.post(t, "did:privy:alice", e.aliceProfile, "key-1", strings.Replace(detailsBody, edit[0], edit[1], 1))
		if other.status != http.StatusConflict || errorCode(other) != "idempotency_conflict" {
			t.Fatalf("same key, %s changed: %d %v", edit[0], other.status, other.body)
		}
	}

	public := e.get(t, r.body["invoiceId"].(string))
	if _, ok := public.body["client"]; public.status != http.StatusOK || ok {
		t.Fatalf("public GET: %d %v; want 200 without the client", public.status, public.body)
	}
	// The pay page doesn't show the supply date: the PDF reads it from the invoice.
	for k, v := range want {
		if k != "client" && k != "supplyDate" && !reflect.DeepEqual(public.body[k], v) {
			t.Fatalf("public GET %s = %v, want %v", k, public.body[k], v)
		}
	}
}

func TestInvoiceKeepsItsIssuerCopy(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	const alice = "did:privy:alice"
	// The setup's billing details: billingBody's.
	old := map[string]any{"name": "Alice Design GmbH", "address": "Hauptstr. 1\n10115 Berlin", "country": "DE",
		"taxId": "DE123456789", "email": "billing@alice.example"}
	made := e.post(t, alice, e.aliceProfile, "key-2", basicBody)
	if made.status != http.StatusCreated || !reflect.DeepEqual(made.body["issuer"], old) {
		t.Fatalf("create: %d issuer %v, want %v", made.status, made.body["issuer"], old)
	}
	details := "/v1/profiles/" + e.aliceProfile + "/billing-details"
	if r := e.call(t, "PUT", details, alice, "", `{"name": "Alice Studio", "address": "Rue 2, Paris", "country": "FR",
		"email": "studio@alice.example"}`); r.status != http.StatusOK {
		t.Fatalf("PUT: %d %v", r.status, r.body)
	}

	id := made.body["invoiceId"].(string)
	// The pay page names the payee; the owner's page shows the whole copy.
	if public := e.get(t, id); public.status != http.StatusOK ||
		!reflect.DeepEqual(public.body["issuer"], map[string]any{"name": old["name"]}) {
		t.Fatalf("public GET after the edit: %d issuer %v, want %v", public.status, public.body["issuer"], old["name"])
	}
	if again := e.post(t, alice, e.aliceProfile, "key-2", basicBody); again.status != http.StatusOK ||
		again.body["invoiceId"] != id || !reflect.DeepEqual(again.body["issuer"], old) {
		t.Fatalf("same key after the edit: %d %v; want the stored invoice with the old issuer", again.status, again.body)
	}
	if got := e.aliceInvoice(t, id).body["issuer"]; !reflect.DeepEqual(got, old) {
		t.Fatalf("owner read after the edit: issuer %v, want %v", got, old)
	}
	newer := e.post(t, alice, e.aliceProfile, "key-3", basicBody)
	if want := map[string]any{"name": "Alice Studio", "address": "Rue 2, Paris", "country": "FR", "taxId": nil,
		"email": "studio@alice.example"}; !reflect.DeepEqual(newer.body["issuer"], want) {
		t.Fatalf("invoice after the edit: issuer %v, want %v", newer.body["issuer"], want)
	}
}

func TestBusinessInvoiceNeedsBillingDetails(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	const alice, bob = "did:privy:alice", "did:privy:bob"
	wallet := `INSERT INTO profile_wallets (profile_id, provider, provider_wallet_id, chain_family, address)
		VALUES ($1, 'privy', $2, 'evm', $3)`
	e.exec(t, wallet, e.walletless, "wallet-2", "0x"+strings.Repeat("a2", 20))
	if r := e.post(t, alice, e.walletless, "key-1", basicBody); r.status != http.StatusConflict ||
		errorCode(r) != "billing_details_required" {
		t.Fatalf("a merchant without billing details: %d %v, want 409", r.status, r.body)
	}
	if r := e.call(t, "PUT", "/v1/profiles/"+e.walletless+"/billing-details", alice, "", billingBody); r.status != http.StatusOK {
		t.Fatalf("PUT: %d %v", r.status, r.body)
	}
	if r := e.post(t, alice, e.walletless, "key-1", basicBody); r.status != http.StatusCreated ||
		r.body["number"] != float64(1) || r.body["issuer"] == nil {
		t.Fatalf("after saving them: %d %v", r.status, r.body)
	}

	e.exec(t, wallet, e.bobProfile, "wallet-3", "0x"+strings.Repeat("b0", 20))
	request := e.post(t, bob, e.bobProfile, "key-1", `{"chainId": 84532, "token": "`+usdc+`", "amount": "5000000",
		"senderName": "Bob"}`)
	if request.status != http.StatusCreated || request.body["issuer"] != nil || request.body["senderName"] != "Bob" {
		t.Fatalf("a personal request: %d %v", request.status, request.body)
	}
}

func unhex(t *testing.T, s string) []byte {
	t.Helper()
	b, err := hex.DecodeString(strings.TrimPrefix(s, "0x"))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func TestCreateInvoiceIsIdempotent(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	first := e.post(t, "did:privy:alice", e.aliceProfile, "key-1", basicBody)
	again := e.post(t, "did:privy:alice", e.aliceProfile, "key-1",
		`{"amount":"5000000","token":"0x`+strings.ToUpper(usdc[2:])+`","chainId":84532}`)
	if first.status != http.StatusCreated {
		t.Fatalf("first: %d %v", first.status, first.body)
	}
	if again.status != http.StatusOK || again.body["invoiceId"] != first.body["invoiceId"] {
		t.Fatalf("same key and body: got %d %v, want 200 with invoice %v", again.status, again.body["invoiceId"], first.body["invoiceId"])
	}
	other := e.post(t, "did:privy:alice", e.aliceProfile, "key-1", `{"chainId": 84532, "token": "`+usdc+`", "amount": "6000000"}`)
	if other.status != http.StatusConflict || errorCode(other) != "idempotency_conflict" {
		t.Fatalf("same key, other body: got %d %v", other.status, other.body)
	}
}

func TestCreateInvoiceSameKeyConcurrently(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	replies := make([]reply, 10)
	var wg sync.WaitGroup
	for i := range replies {
		wg.Add(1)
		go func() {
			defer wg.Done()
			replies[i] = e.post(t, "did:privy:alice", e.aliceProfile, "key-race", basicBody)
		}()
	}
	wg.Wait()
	created := 0
	for _, r := range replies {
		switch {
		case r.status == http.StatusCreated:
			created++
		case r.status != http.StatusOK:
			t.Fatalf("got %d %v", r.status, r.body)
		}
		if r.body["invoiceId"] != replies[0].body["invoiceId"] {
			t.Fatalf("two invoices for one key: %v and %v", r.body["invoiceId"], replies[0].body["invoiceId"])
		}
	}
	if created != 1 {
		t.Fatalf("%d replies were 201, want 1", created)
	}
}

func TestCreateInvoiceErrors(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	body := func(fields string) string { return `{"chainId": 84532, "token": "` + usdc + `", ` + fields + `}` }
	tests := []struct {
		name, user, profile, key, body string
		status                         int
		code                           string
	}{
		{"expiresIn 900", "did:privy:alice", e.aliceProfile, "k1", body(`"amount": "1000000", "expiresIn": 900`), 201, ""},
		{"under 1.00 USDC", "did:privy:alice", e.aliceProfile, "k-min", body(`"amount": "999999"`), 422, "invalid_value"},
		{"under 1.00 USD", "did:privy:alice", e.aliceProfile, "k-min-usd", `{"amountUsd": "0.99"}`, 422, "invalid_value"},
		{"expiresIn 365 days", "did:privy:alice", e.aliceProfile, "k2", body(`"amount": "1000000", "expiresIn": 31536000`), 201, ""},
		{"amount 2^256-1", "did:privy:alice", e.aliceProfile, "k3", body(`"amount": "` + uint256Max + `"`), 201, ""},
		{"expiresIn 899", "did:privy:alice", e.aliceProfile, "k4", body(`"amount": "1000000", "expiresIn": 899`), 422, "invalid_value"},
		{"expiresIn over 365 days", "did:privy:alice", e.aliceProfile, "k5", body(`"amount": "1000000", "expiresIn": 31536001`), 422, "invalid_value"},
		{"expiresIn 0", "did:privy:alice", e.aliceProfile, "k6", body(`"amount": "1000000", "expiresIn": 0`), 422, "invalid_value"},
		{"amount 0", "did:privy:alice", e.aliceProfile, "k7", body(`"amount": "0"`), 422, "invalid_value"},
		{"amount 2^256", "did:privy:alice", e.aliceProfile, "k8", body(`"amount": "115792089237316195423570985008687907853269984665640564039457584007913129639936"`), 422, "invalid_value"},
		{"amount with a fraction", "did:privy:alice", e.aliceProfile, "k9", body(`"amount": "1.5"`), 422, "invalid_value"},
		{"negative amount", "did:privy:alice", e.aliceProfile, "k10", body(`"amount": "-1"`), 422, "invalid_value"},
		{"unknown token", "did:privy:alice", e.aliceProfile, "k11", `{"chainId": 84532, "token": "0x3333333333333333333333333333333333333333", "amount": "1000000"}`, 422, "invalid_value"},
		{"disabled token", "did:privy:alice", e.aliceProfile, "k12", `{"chainId": 84532, "token": "0x2222222222222222222222222222222222222222", "amount": "1000000"}`, 422, "invalid_value"},
		{"unknown chain", "did:privy:alice", e.aliceProfile, "k13", `{"chainId": 1, "token": "` + usdc + `", "amount": "1000000"}`, 422, "invalid_value"},
		{"profile without a wallet", "did:privy:alice", e.walletless, "k14", body(`"amount": "1000000"`), 422, "invalid_value"},
		{"recipient in the request", "did:privy:alice", e.aliceProfile, "k15", body(`"amount": "1000000", "recipient": "` + aliceWallet + `"`), 400, "malformed_request"},
		{"amount as a number", "did:privy:alice", e.aliceProfile, "k16", body(`"amount": 1`), 400, "malformed_request"},
		{"two JSON objects", "did:privy:alice", e.aliceProfile, "k17", body(`"amount": "1000000"`) + `{}`, 400, "malformed_request"},
		{"no Idempotency-Key", "did:privy:alice", e.aliceProfile, "", body(`"amount": "1000000"`), 400, "malformed_request"},
		{"Idempotency-Key over 255", "did:privy:alice", e.aliceProfile, strings.Repeat("k", 256), body(`"amount": "1000000"`), 400, "malformed_request"},
		{"chainId above 2^63-1", "did:privy:alice", e.aliceProfile, "k20", `{"chainId": 9223372036854775808, "token": "` + usdc + `", "amount": "1000000"}`, 422, "invalid_value"},
		{"amount longer than 78 digits", "did:privy:alice", e.aliceProfile, "k21", body(`"amount": "` + strings.Repeat("9", 79) + `"`), 422, "invalid_value"},
		{"Idempotency-Key not UTF-8", "did:privy:alice", e.aliceProfile, "k\xff", body(`"amount": "1000000"`), 400, "malformed_request"},
		{"Idempotency-Key a job's", "did:privy:alice", e.aliceProfile, "job:00000000-0000-0000-0000-000000000000:0", body(`"amount": "1000000"`), 400, "malformed_request"},
		{"Idempotency-Key a link's", "did:privy:alice", e.aliceProfile, "link:00000000-0000-0000-0000-000000000000:k", body(`"amount": "1000000"`), 400, "malformed_request"},
		{"Idempotency-Key a retainer's", "did:privy:alice", e.aliceProfile, "retainer:00000000-0000-0000-0000-000000000000:1", body(`"amount": "1000000"`), 400, "malformed_request"},
		{"longest texts", "did:privy:alice", e.aliceProfile, "k22", body(`"amount": "1000000", "title": "` + strings.Repeat("é", 200) +
			`", "note": "` + strings.Repeat("n", 2000) + `", "client": {"name": "` + strings.Repeat("c", 200) +
			`", "email": "` + strings.Repeat("e", 242) + `@example.com", "address": "` + strings.Repeat("a", 500) +
			`"}, "senderName": "` + strings.Repeat("s", 100) + `"`), 201, ""},
		{"title over 200", "did:privy:alice", e.aliceProfile, "k23", body(`"amount": "1000000", "title": "` + strings.Repeat("é", 201) + `"`), 422, "invalid_value"},
		{"note over 2000", "did:privy:alice", e.aliceProfile, "k24", body(`"amount": "1000000", "note": "` + strings.Repeat("n", 2001) + `"`), 422, "invalid_value"},
		{"client name over 200", "did:privy:alice", e.aliceProfile, "k25", body(`"amount": "1000000", "client": {"name": "` + strings.Repeat("c", 201) + `"}`), 422, "invalid_value"},
		{"client email over 254", "did:privy:alice", e.aliceProfile, "k26", body(`"amount": "1000000", "client": {"email": "` + strings.Repeat("e", 243) + `@example.com"}`), 422, "invalid_value"},
		{"client address over 500", "did:privy:alice", e.aliceProfile, "k27", body(`"amount": "1000000", "client": {"address": "` + strings.Repeat("a", 501) + `"}`), 422, "invalid_value"},
		{"client email without @", "did:privy:alice", e.aliceProfile, "k28", body(`"amount": "1000000", "client": {"email": "bob.example.com"}`), 422, "invalid_value"},
		{"client email with a name", "did:privy:alice", e.aliceProfile, "k29", body(`"amount": "1000000", "client": {"email": "Bob <bob@example.com>"}`), 422, "invalid_value"},
		{"title with a NUL", "did:privy:alice", e.aliceProfile, "k30", body(`"amount": "1000000", "title": "a\u0000b"`), 422, "invalid_value"},
		{"senderName over 100", "did:privy:alice", e.aliceProfile, "k35", body(`"amount": "1000000", "senderName": "` + strings.Repeat("é", 101) + `"`), 422, "invalid_value"},
		{"senderName with a NUL", "did:privy:alice", e.aliceProfile, "k36", body(`"amount": "1000000", "senderName": "a\u0000b"`), 422, "invalid_value"},
		{"dueDate not a day", "did:privy:alice", e.aliceProfile, "k31", body(`"amount": "1000000", "dueDate": "2026-02-30"`), 422, "invalid_value"},
		{"dueDate with a time", "did:privy:alice", e.aliceProfile, "k32", body(`"amount": "1000000", "dueDate": "2026-11-01T00:00:00Z"`), 422, "invalid_value"},
		{"dueDate year 0", "did:privy:alice", e.aliceProfile, "k33", body(`"amount": "1000000", "dueDate": "0000-01-01"`), 422, "invalid_value"},
		{"supplyDate not a day", "did:privy:alice", e.aliceProfile, "k40", body(`"amount": "1000000", "supplyDate": "2026-02-30"`), 422, "invalid_value"},
		{"supplyDate written another way", "did:privy:alice", e.aliceProfile, "k41", body(`"amount": "1000000", "supplyDate": "31.10.2026"`), 422, "invalid_value"},
		{"reference too long", "did:privy:alice", e.aliceProfile, "k42", body(`"amount": "1000000", "reference": "` + strings.Repeat("é", 101) + `"`), 422, "invalid_value"},
		{"reference on two lines", "did:privy:alice", e.aliceProfile, "k43", body(`"amount": "1000000", "reference": "PO\n1"`), 422, "invalid_value"},
		{"agreedValue in no listed currency", "did:privy:alice", e.aliceProfile, "k44", body(`"amount": "1000000", "agreedValue": {"currency": "XXX", "amount": "1000000", "date": "2026-10-01"}`), 422, "invalid_value"},
		{"agreedValue currency in lower case", "did:privy:alice", e.aliceProfile, "k45", body(`"amount": "1000000", "agreedValue": {"currency": "eur", "amount": "1000000", "date": "2026-10-01"}`), 422, "invalid_value"},
		{"agreedValue cents of a cent", "did:privy:alice", e.aliceProfile, "k46", body(`"amount": "1000000", "agreedValue": {"currency": "EUR", "amount": "1.005", "date": "2026-10-01"}`), 422, "invalid_value"},
		{"agreedValue yen with decimals", "did:privy:alice", e.aliceProfile, "k47", body(`"amount": "1000000", "agreedValue": {"currency": "JPY", "amount": "1.5", "date": "2026-10-01"}`), 422, "invalid_value"},
		{"agreedValue of zero", "did:privy:alice", e.aliceProfile, "k48", body(`"amount": "1000000", "agreedValue": {"currency": "EUR", "amount": "0.00", "date": "2026-10-01"}`), 422, "invalid_value"},
		{"agreedValue of 13 digits", "did:privy:alice", e.aliceProfile, "k49", body(`"amount": "1000000", "agreedValue": {"currency": "EUR", "amount": "1000000000000", "date": "2026-10-01"}`), 422, "invalid_value"},
		{"agreedValue without a date", "did:privy:alice", e.aliceProfile, "k50", body(`"amount": "1000000", "agreedValue": {"currency": "EUR", "amount": "1000000"}`), 422, "invalid_value"},
		{"client country lower case", "did:privy:alice", e.aliceProfile, "k37", body(`"amount": "1000000", "client": {"country": "de"}`), 422, "invalid_value"},
		{"client country not assigned", "did:privy:alice", e.aliceProfile, "k38", body(`"amount": "1000000", "client": {"country": "XK"}`), 422, "invalid_value"},
		{"client taxId over 50", "did:privy:alice", e.aliceProfile, "k39", body(`"amount": "1000000", "client": {"taxId": "` + strings.Repeat("1", 51) + `"}`), 422, "invalid_value"},
		{"unknown client field", "did:privy:alice", e.aliceProfile, "k34", body(`"amount": "1000000", "client": {"phone": "1"}`), 400, "malformed_request"},
		{"no access token", "", e.aliceProfile, "k18", body(`"amount": "1000000"`), 401, "unauthorized"},
		{"another user's profile", "did:privy:bob", e.aliceProfile, "k19", body(`"amount": "1000000"`), 403, "forbidden"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			r := e.post(t, tt.user, tt.profile, tt.key, tt.body)
			if r.status != tt.status || errorCode(r) != tt.code {
				t.Fatalf("got %d %q %v, want %d %q", r.status, errorCode(r), r.body, tt.status, tt.code)
			}
		})
	}
}

func TestGetInvoiceNotFound(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	for _, id := range []string{"0x" + strings.Repeat("ab", 32), "not-an-id"} {
		if r := e.get(t, id); r.status != http.StatusNotFound || errorCode(r) != "invoice_not_found" {
			t.Fatalf("%s: got %d %v", id, r.status, r.body)
		}
	}
}

func TestGetInvoiceKeepsTheConfirmingTotal(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	created := e.post(t, "did:privy:alice", e.aliceProfile, "key-1", basicBody)
	id := created.body["invoiceId"].(string)
	receive := e.get(t, id).body["receiveAddress"].(string)
	ctx := context.Background()
	_, err := e.pool.Exec(ctx, `
		WITH cur AS (UPDATE chain_cursors SET last_scanned_block = 1000, last_finalized_block = 980, last_finalized_time = 1
		             WHERE chain_id = 84532)
		INSERT INTO chain_transfers (chain_id, chain_family, token_contract, invoice_id, tx_hash, log_index, block_hash,
		    block_number, block_time, from_address, to_address, amount, status, detected_finalized_block)
		VALUES (84532, 'evm', $1, $2, '0x' || repeat('01', 32), 0, '0x' || repeat('01', 32), 1000, 2, $3, $3, 1, 'detected', 900),
		       (84532, 'evm', $1, $2, '0x' || repeat('02', 32), 1, '0x' || repeat('02', 32), 1000, 2, $3, $3, 1, 'detected', NULL)`,
		usdc, id, receive)
	if err != nil {
		t.Fatal(err)
	}
	counts := func() [][2]any {
		var out [][2]any
		for _, d := range e.get(t, id).body["deposits"].([]any) {
			m := d.(map[string]any)
			out = append(out, [2]any{m["blocksLeft"], m["blocksTotal"]})
		}
		return out
	}
	if got := counts(); !reflect.DeepEqual(got, [][2]any{{float64(20), float64(100)}, {float64(20), float64(20)}}) {
		t.Fatalf("at finalized 980: %v", got)
	}
	if _, err := e.pool.Exec(ctx, "UPDATE chain_cursors SET last_finalized_block = 990 WHERE chain_id = 84532"); err != nil {
		t.Fatal(err)
	}
	if got := counts(); !reflect.DeepEqual(got, [][2]any{{float64(10), float64(100)}, {float64(10), float64(10)}}) {
		t.Fatalf("at finalized 990: %v", got)
	}
	// Past the head and still detected, as an option of 10,000 USD or more waits for finalized: no count to show.
	if _, err := e.pool.Exec(ctx, "UPDATE chain_cursors SET last_finalized_block = 1000 WHERE chain_id = 84532"); err != nil {
		t.Fatal(err)
	}
	if got := counts(); !reflect.DeepEqual(got, [][2]any{{float64(0), float64(0)}, {float64(0), float64(0)}}) {
		t.Fatalf("at head 1000: %v", got)
	}
}

// A wallet equal to the token: terms settle() would refuse.
func TestCreateInvoiceRefusesUnsettleableTerms(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	_, err := e.pool.Exec(context.Background(), `INSERT INTO profile_wallets (profile_id, provider, provider_wallet_id,
		chain_family, address) VALUES ($1, 'privy', 'wallet-2', 'evm', $2)`, e.walletless, usdc)
	if err != nil {
		t.Fatal(err)
	}
	e.exec(t, `INSERT INTO profile_billing_details (profile_id, name, address, country, contact_email)
		VALUES ($1, 'Alice Shop', 'Main St 1', 'DE', 'shop@alice.example')`, e.walletless)
	r := e.post(t, "did:privy:alice", e.walletless, "key-1", basicBody)
	if r.status != http.StatusUnprocessableEntity || errorCode(r) != "invalid_value" {
		t.Fatalf("got %d %v", r.status, r.body)
	}
}

func TestGetInvoiceListsDepositsWithProgress(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	created := e.post(t, "did:privy:alice", e.aliceProfile, "key-1", basicBody)
	id := created.body["invoiceId"].(string)
	receive := e.get(t, id).body["receiveAddress"].(string)
	expires, _ := time.Parse(time.RFC3339, created.body["expiresAt"].(string))
	payer := "0x" + strings.Repeat("ab", 20)
	_, err := e.pool.Exec(context.Background(), `
		WITH cur AS (UPDATE chain_cursors SET last_scanned_block = 1000, last_finalized_block = 980, last_finalized_time = $4
		             WHERE chain_id = 84532)
		INSERT INTO chain_transfers (chain_id, chain_family, token_contract, invoice_id, tx_hash, log_index, block_hash,
		    block_number, block_time, from_address, to_address, amount, status)
		VALUES (84532, 'evm', $1, $2, '0x' || repeat('01', 32), 0, '0x' || repeat('01', 32), 970, $4 - 20, $5, $3, 2000000, 'confirmed'),
		       (84532, 'evm', $1, $2, '0x' || repeat('02', 32), 1, '0x' || repeat('02', 32), 1000, $4 + 40, $3, $3, 1000000, 'detected'),
		       (84532, 'evm', $1, $2, '0x' || repeat('03', 32), 2, '0x' || repeat('03', 32), 999, $4 + 38, $3, $3, 7000000, 'reorged')`,
		usdc, id, receive, expires.Unix()-100, payer)
	if err != nil {
		t.Fatal(err)
	}
	r := e.get(t, id)
	deposits, _ := r.body["deposits"].([]any)
	if r.status != http.StatusOK || len(deposits) != 2 {
		t.Fatalf("got %d %v", r.status, r.body["deposits"])
	}
	final, pending := deposits[0].(map[string]any), deposits[1].(map[string]any)
	if final["status"] != "confirmed" || final["amount"] != "2000000" || final["blocksLeft"] != float64(0) ||
		final["secondsLeft"] != float64(0) || final["late"] != false ||
		final["blockTime"] != time.Unix(expires.Unix()-120, 0).UTC().Format(time.RFC3339) {
		t.Fatalf("final deposit %v", final)
	}
	if pending["status"] != "detected" || pending["blocksLeft"] != float64(20) || pending["secondsLeft"] != float64(40) ||
		pending["txHash"] != "0x"+strings.Repeat("02", 32) || pending["late"] != false || pending["from"] != nil ||
		pending["blockTime"] != time.Unix(expires.Unix()-60, 0).UTC().Format(time.RFC3339) {
		t.Fatalf("pending deposit %v", pending)
	}
	// The owner's page reads each transfer's amount and progress, without its chain details.
	owner := e.aliceInvoice(t, id)
	var progress []any
	for _, d := range deposits {
		d := maps.Clone(d.(map[string]any))
		for _, k := range []string{"txHash", "logIndex", "blockNumber", "blockTime"} {
			delete(d, k)
		}
		progress = append(progress, d)
	}
	if !reflect.DeepEqual(owner.body["deposits"], progress) {
		t.Fatalf("owner deposits %v, want %v", owner.body["deposits"], progress)
	}
	list := e.call(t, "GET", "/v1/profiles/"+e.aliceProfile+"/invoices", "did:privy:alice", "", "")
	items, _ := list.body["items"].([]any)
	if r.body["confirming"] != true || owner.body["confirming"] != true || len(items) != 1 ||
		items[0].(map[string]any)["confirming"] != true {
		t.Fatalf("confirming: read %v, owner %v, list %v", r.body["confirming"], owner.body["confirming"], list.body)
	}
	if fresh := e.get(t, e.post(t, "did:privy:alice", e.aliceProfile, "key-2", basicBody).body["invoiceId"].(string)); !reflect.DeepEqual(fresh.body["deposits"], []any{}) {
		t.Fatalf("no deposits should be [], got %v", fresh.body["deposits"])
	} else if fresh.body["confirming"] != false {
		t.Fatalf("an invoice with no payment is not confirming: %v", fresh.body["confirming"])
	}
}

// The head sits at safe, 10 minutes behind, until a deposit's batch has 12 Ethereum confirmations, about 4 minutes.
func TestArbitrumTimeLeftCountsFromTheDepositNotFromSafe(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	created := e.post(t, "did:privy:alice", e.aliceProfile, "key-1", basicBody)
	id := created.body["invoiceId"].(string)
	receive := e.get(t, id).body["receiveAddress"].(string)
	expires, _ := time.Parse(time.RFC3339, created.body["expiresAt"].(string))
	safe := expires.Unix() - 1000
	_, err := e.pool.Exec(context.Background(), `
		WITH c AS (UPDATE chains SET confirm_tag = 'arbitrum_batch' WHERE chain_id = 84532),
		     cur AS (UPDATE chain_cursors SET last_finalized_block = 1000, last_finalized_time = $4,
		                 last_scanned_block = 3400, last_scanned_time = $4::bigint + 600 WHERE chain_id = 84532)
		INSERT INTO chain_transfers (chain_id, chain_family, token_contract, invoice_id, tx_hash, log_index, block_hash,
		    block_number, block_time, from_address, to_address, amount, status)
		VALUES (84532, 'evm', $1, $2, '0x' || repeat('01', 32), 0, '0x' || repeat('01', 32), 3160, $4::bigint + 540, $3, $3, 1, 'detected'),
		       (84532, 'evm', $1, $2, '0x' || repeat('02', 32), 0, '0x' || repeat('02', 32), 2200, $4::bigint + 300, $3, $3, 1, 'detected')`,
		usdc, id, receive, safe)
	if err != nil {
		t.Fatal(err)
	}
	var got [][2]any
	for _, d := range e.get(t, id).body["deposits"].([]any) {
		m := d.(map[string]any)
		got = append(got, [2]any{m["blocksLeft"], m["secondsLeft"]})
	}
	// Paid 1 minute ago: 3 minutes left, not the 9 safe still has to cover. Paid 5 minutes ago: overdue, no time shown.
	// No block count: the batch confirms at once, so the blocks safe still trails by would only mislead.
	if want := [][2]any{{float64(0), float64(0)}, {float64(0), float64(180)}}; !reflect.DeepEqual(got, want) {
		t.Fatalf("blocks and seconds left %v, want %v", got, want)
	}
}

func TestListInvoices(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	path := "/v1/profiles/" + e.aliceProfile + "/invoices"
	empty := e.call(t, "GET", path, "did:privy:alice", "", "")
	if empty.status != http.StatusOK || !reflect.DeepEqual(empty.body, map[string]any{"items": []any{}, "nextCursor": nil}) {
		t.Fatalf("new profile: %d %v", empty.status, empty.body)
	}
	var ids []any
	for _, key := range []string{"key-1", "key-2", "key-3"} {
		ids = append(ids, e.post(t, "did:privy:alice", e.aliceProfile, key, detailsBody).body["invoiceId"])
	}

	var got []any
	cursor := ""
	for page := 1; ; page++ {
		r := e.call(t, "GET", path+"?limit=2&cursor="+cursor, "did:privy:alice", "", "")
		items, _ := r.body["items"].([]any)
		if r.status != http.StatusOK || len(items) != []int{2, 1}[page-1] {
			t.Fatalf("page %d: %d %v", page, r.status, r.body)
		}
		for _, it := range items {
			item := it.(map[string]any)
			if _, ok := item["deposits"]; ok || item["title"] != "Logo design" || item["dueDate"] != "2099-11-01" ||
				!reflect.DeepEqual(item["client"], map[string]any{"name": "Bob Ltd", "email": "bob@example.com"}) {
				t.Fatalf("item %v", item)
			}
			got = append(got, item["number"], item["invoiceId"])
		}
		next, _ := r.body["nextCursor"].(string)
		if next == "" {
			break
		}
		cursor = next
	}
	if want := []any{float64(3), ids[2], float64(2), ids[1], float64(1), ids[0]}; !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v\nwant %v", got, want)
	}

	first := ids[0].(string)
	sent, settled := "0x"+strings.Repeat("0a", 32), "0x"+strings.Repeat("0b", 32)
	if _, err := e.pool.Exec(context.Background(), `INSERT INTO settlement_intents (invoice_id, status, nonce, tx_hash, raw_tx)
		VALUES ($1, 'sent', 0, $2, '\x00')`, first, sent); err != nil {
		t.Fatal(err)
	}
	// Only a webhook carries the hash; it is the owner's read at send time.
	hash := func() string {
		inv, err := invoice.NewService(e.pool).GetOfProfile(context.Background(), e.aliceProfile, first)
		if err != nil {
			t.Fatal(err)
		}
		return inv.SettlementTxHash
	}
	if got := hash(); got != "" {
		t.Fatalf("sent: settlementTxHash %v, want none", got)
	}
	if _, err := e.pool.Exec(context.Background(), `
		WITH i AS (UPDATE settlement_intents SET status = 'confirmed', tx_hash = $2 WHERE invoice_id = $1)
		UPDATE invoices SET settlement_status = 'settled' WHERE id = $1`, first, settled); err != nil {
		t.Fatal(err)
	}
	if got := hash(); got != settled {
		t.Fatalf("settled: settlementTxHash %v, want %s", got, settled)
	}

	for _, c := range []struct {
		query, code string
		status      int
	}{
		{"?limit=x", "malformed_request", http.StatusBadRequest},
		{"?limit=0", "invalid_value", http.StatusUnprocessableEntity},
		{"?limit=101", "invalid_value", http.StatusUnprocessableEntity},
		{"?cursor=nope", "invalid_value", http.StatusUnprocessableEntity},
	} {
		if r := e.call(t, "GET", path+c.query, "did:privy:alice", "", ""); r.status != c.status || errorCode(r) != c.code {
			t.Fatalf("%s: %d %v, want %d %s", c.query, r.status, r.body, c.status, c.code)
		}
	}
	if r := e.call(t, "GET", path, "", "", ""); r.status != http.StatusUnauthorized {
		t.Fatalf("without a token: %d", r.status)
	}
	if r := e.call(t, "GET", path, "did:privy:bob", "", ""); r.status != http.StatusForbidden || errorCode(r) != "forbidden" {
		t.Fatalf("Bob: %d %v, want 403", r.status, r.body)
	}
}

func TestOwnerSeesWhyAPaidInvoiceWaits(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	ctx := context.Background()
	id := e.post(t, "did:privy:alice", e.aliceProfile, "key-1", basicBody).body["invoiceId"].(string)
	owner := func() any {
		return e.call(t, "GET", "/v1/profiles/"+e.aliceProfile+"/invoices/"+id, "did:privy:alice", "", "").body["settlementWait"]
	}
	if got := owner(); got != nil {
		t.Fatalf("open invoice: settlementWait %v, want null", got)
	}
	finalized := time.Date(2026, 10, 13, 12, 0, 0, 0, time.UTC)
	next := time.Now().Add(30 * time.Minute).Truncate(time.Second).UTC() // a wait still ahead
	if _, err := e.pool.Exec(ctx, `
		WITH cur AS (UPDATE chain_cursors SET last_finalized_time = $2 WHERE chain_id = 84532)
		UPDATE invoices SET payment_status = 'paid' WHERE id = $1`, id, finalized.Unix()); err != nil {
		t.Fatal(err)
	}
	if got, want := owner(), map[string]any{"kind": "signing", "until": nil, "secondsLeft": nil}; !reflect.DeepEqual(got, want) {
		t.Fatalf("paid, no intent yet: %v, want %v", got, want)
	}
	until := next.Format(time.RFC3339)
	for _, c := range []struct {
		name, set string
		want      map[string]any
	}{
		{"pending", "status = 'pending', wait = NULL", map[string]any{"kind": "signing", "until": nil, "secondsLeft": nil}},
		{"retrying", "status = 'pending', wait = 'retry'", map[string]any{"kind": "retrying", "until": until, "secondsLeft": nil}},
		{"daily limit", "status = 'pending', wait = 'cap'", map[string]any{"kind": "dailyLimit", "until": until, "secondsLeft": nil}},
		{"sent, finalizing", "status = 'sent', wait = NULL",
			map[string]any{"kind": "finalizing", "until": nil, "secondsLeft": float64(120)}},
		{"sent, unresolved", "status = 'sent', wait = 'unresolved'",
			map[string]any{"kind": "retrying", "until": until, "secondsLeft": nil}},
		{"refused", "status = 'refused', wait = NULL", map[string]any{"kind": "refused", "until": nil, "secondsLeft": nil}},
	} {
		if _, err := e.pool.Exec(ctx, `INSERT INTO settlement_intents (invoice_id, status, nonce, tx_hash, raw_tx, next_attempt_at)
			VALUES ($1, 'sent', 0, '0x' || repeat('0a', 32), '\x00', $2)
			ON CONFLICT (invoice_id) DO UPDATE SET next_attempt_at = $2, signed_at = $3, `+c.set, id, next, finalized.Add(2*time.Minute)); err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}
		if got := owner(); !reflect.DeepEqual(got, c.want) {
			t.Fatalf("%s: settlementWait %v, want %v", c.name, got, c.want)
		}
	}
	if _, ok := e.get(t, id).body["settlementWait"]; ok {
		t.Fatal("the public read shows settlementWait")
	}
	if _, err := e.pool.Exec(ctx, `UPDATE settlement_intents SET status = 'sent', wait = 'unresolved',
		next_attempt_at = now() - interval '1 minute' WHERE invoice_id = $1`, id); err != nil {
		t.Fatal(err)
	}
	if got := owner().(map[string]any)["kind"]; got != "finalizing" {
		t.Fatalf("an unresolved wait that has passed: kind %v, want finalizing", got)
	}
	if _, err := e.pool.Exec(ctx, `
		WITH i AS (UPDATE settlement_intents SET status = 'confirmed' WHERE invoice_id = $1)
		UPDATE invoices SET settlement_status = 'settled' WHERE id = $1`, id); err != nil {
		t.Fatal(err)
	}
	if got := owner(); got != nil {
		t.Fatalf("settled: settlementWait %v, want null", got)
	}
}

func TestGetProfileInvoice(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	id := e.post(t, "did:privy:alice", e.aliceProfile, "key-1", detailsBody).body["invoiceId"].(string)
	path := func(profile, invoice string) string { return "/v1/profiles/" + profile + "/invoices/" + invoice }

	r := e.call(t, "GET", path(e.aliceProfile, id), "did:privy:alice", "", "")
	if r.status != http.StatusOK {
		t.Fatalf("owner: %d %v", r.status, r.body)
	}
	public := e.get(t, id)
	shaped := map[string]bool{"options": true, "deposits": true, "issuer": true, "depositSummary": true,
		"replacedBy": true, "crossChain": true}
	for k, v := range public.body {
		if ov, ok := r.body[k]; ok && !shaped[k] && !reflect.DeepEqual(ov, v) {
			t.Fatalf("%s = %v, public GET gives %v", k, ov, v)
		}
	}
	if want := map[string]any{"name": "Bob Ltd", "email": "bob@example.com", "address": "Main St 1\nBerlin",
		"country": "DE", "taxId": "DE999999999"}; !reflect.DeepEqual(r.body["client"], want) {
		t.Fatalf("client %v, want %v", r.body["client"], want)
	}

	for _, c := range []struct {
		name, profile, invoice, user, code string
		status                             int
	}{
		{"another profile of the user", e.walletless, id, "did:privy:alice", "invoice_not_found", http.StatusNotFound},
		{"missing", e.aliceProfile, "0x" + strings.Repeat("ab", 32), "did:privy:alice", "invoice_not_found", http.StatusNotFound},
		{"not an id", e.aliceProfile, "not-an-id", "did:privy:alice", "invoice_not_found", http.StatusNotFound},
		{"another user", e.aliceProfile, id, "did:privy:bob", "forbidden", http.StatusForbidden},
	} {
		if r := e.call(t, "GET", path(c.profile, c.invoice), c.user, "", ""); r.status != c.status || errorCode(r) != c.code {
			t.Fatalf("%s: %d %v, want %d %s", c.name, r.status, r.body, c.status, c.code)
		}
	}
	if r := e.call(t, "GET", path(e.aliceProfile, id), "", "", ""); r.status != http.StatusUnauthorized {
		t.Fatalf("without a token: %d", r.status)
	}
}

func TestHugeAmountUSDIsRefusedBeforeParsing(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	body := `{"amountUsd": "` + strings.Repeat("9", 1<<20-100) + `"}`
	start := time.Now()
	r := e.post(t, "did:privy:alice", e.aliceProfile, "huge-usd", body)
	took := time.Since(start)
	if r.status != http.StatusUnprocessableEntity {
		t.Fatalf("status %d %v, want 422", r.status, r.body)
	}
	if took > 300*time.Millisecond {
		t.Fatalf("a refused 1 MB amountUsd took %v, want under 300ms (the pattern alone)", took)
	}
}
