package x402_test

import (
	"context"
	"crypto/ecdsa"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/ethereum/go-ethereum/ethclient"
	"github.com/forwend/forwend/apps/backend/internal/chaintest"
	"github.com/forwend/forwend/apps/backend/internal/database"
	"github.com/forwend/forwend/apps/backend/internal/database/databasetest"
	"github.com/forwend/forwend/apps/backend/internal/x402"
	"github.com/forwend/forwend/apps/backend/internal/x402/x402test"
	"github.com/jackc/pgx/v5/pgxpool"
)

// chainEnv is a profile that takes x402 payments in an EIP-3009 token on Anvil, and an agent holding that token.
type chainEnv struct {
	anvil       *chaintest.Anvil
	pool        *pgxpool.Pool
	facilitator *x402test.Facilitator
	service     *x402.Service
	caller      x402.Caller
	agent       *ecdsa.PrivateKey
	token       string
}

func newChainEnv(t *testing.T) chainEnv {
	t.Helper()
	ctx := context.Background()
	e := chainEnv{anvil: chaintest.Start(t)}
	e.token = e.anvil.DeployAuthToken()
	e.agent, _ = crypto.GenerateKey()
	e.anvil.Send(e.token, "mint(address,uint256)", crypto.PubkeyToAddress(e.agent.PublicKey).Hex(), "1000000")
	var err error
	if e.pool, err = database.Open(ctx, databasetest.Migrated(t, database.Migrate)); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(e.pool.Close)
	if err := e.pool.QueryRow(ctx, `
		WITH c AS (INSERT INTO chains (chain_id, chain_family, name, enabled) VALUES ($1, 'evm', 'anvil', true) RETURNING chain_id),
		     t AS (INSERT INTO tokens (chain_id, chain_family, contract, symbol, decimals, enabled, eip3009_name, eip3009_version)
		           SELECT chain_id, 'evm', $2, 'mUSD', 6, true, 'Mock USD', '2' FROM c),
		     u AS (INSERT INTO users (privy_user_id) VALUES ('did:privy:alice') RETURNING id),
		     p AS (INSERT INTO profiles (user_id, kind) SELECT id, 'freelancer' FROM u RETURNING id),
		     w AS (INSERT INTO profile_wallets (profile_id, provider, provider_wallet_id, chain_family, address)
		           SELECT id, 'privy', 'wallet', 'evm', '0x1111111111111111111111111111111111111111' FROM p)
		SELECT id::text FROM p`, chaintest.ChainID, e.token).Scan(&e.caller.ProfileID); err != nil {
		t.Fatal(err)
	}
	e.facilitator = x402test.NewFacilitator(t, x402.Network(chaintest.ChainID))
	f, err := x402.NewFacilitator(e.facilitator.URL, "", "", true)
	if err != nil {
		t.Fatal(err)
	}
	e.service = x402.NewService(e.pool, f, func(uint64) (*ethclient.Client, error) { return ethclient.NewClient(e.anvil.RPC), nil })
	return e
}

// pay verifies an agent payment of 0.01 and returns its id and authorization.
func (e chainEnv) pay(t *testing.T, key string) (string, x402.Authorization) {
	t.Helper()
	req, err := e.service.Requirements(context.Background(), e.caller, "0.01")
	if err != nil || len(req) != 1 {
		t.Fatalf("requirements %+v %v", req, err)
	}
	a := x402test.Authorization(t, crypto.PubkeyToAddress(e.agent.PublicKey), req[0])
	p, _, err := e.service.Pay(context.Background(), e.caller, key, x402.PayRequest{
		Signature: x402test.Header(t, e.agent, req[0], a), Price: "0.01",
		Resource: x402.Resource{URL: "https://api.example/weather"}})
	if err != nil {
		t.Fatal(err)
	}
	return p.ID, a
}

// send is the facilitator sending the agent's transfer on Anvil, once per nonce as a facilitator does: it returns the
// transaction hash, or "" on error. Anvil mines it on the next Mine.
func (e chainEnv) send(a x402.Authorization, signature string) string {
	sentMu.Lock()
	defer sentMu.Unlock()
	if hash, ok := sentNonces[a.Nonce]; ok {
		return hash
	}
	sig := strings.TrimPrefix(signature, "0x")
	data, err := chaintest.Calldata("transferWithAuthorization(address,address,uint256,uint256,uint256,bytes32,uint8,bytes32,bytes32)",
		a.From, a.To, a.Value, a.ValidAfter, a.ValidBefore, a.Nonce, "0x"+sig[128:130], "0x"+sig[:64], "0x"+sig[64:128])
	if err != nil {
		return ""
	}
	var hash string
	if err := e.anvil.RPC.Call(&hash, "eth_sendTransaction", map[string]any{"from": chaintest.Sender, "to": e.token,
		"data": hexutil.Bytes(data)}); err != nil {
		return ""
	}
	sentNonces[a.Nonce] = hash
	return hash
}

var (
	sentMu     sync.Mutex
	sentNonces = map[string]string{}
)

func TestAPendingSettleIsSettledOnceItsTransferIsMined(t *testing.T) {
	t.Parallel()
	e := newChainEnv(t)
	e.facilitator.OnSettle = func(a x402.Authorization, sig string) (int, *x402.SettleResponse) {
		return http.StatusInternalServerError, &x402.SettleResponse{ErrorReason: "settlement_pending", Transaction: e.send(a, sig)}
	}
	id, _ := e.pay(t, "one")
	ctx := context.Background()
	p, err := e.service.Settle(ctx, e.caller, id)
	if err != nil || p.Status != x402.Settling || len(p.TxHash) != 66 || p.Response().Success {
		t.Fatalf("pending settle: %+v %v", p, err)
	}
	if err := e.service.Release(ctx, e.caller, id); !errors.Is(err, x402.ErrSettled) {
		t.Fatalf("release while settling: %v", err)
	}
	asked := e.facilitator.Settled()
	e.anvil.Mine(1)
	if p, err = e.service.Settle(ctx, e.caller, id); err != nil || p.Status != x402.Settled || len(p.TxHash) != 66 {
		t.Fatalf("settle after the transfer was mined: %+v %v", p, err)
	}
	if e.facilitator.Settled() != asked {
		t.Fatal("the facilitator was asked to send the transfer again")
	}
}

func TestALostSettleAnswerIsReadFromTheChain(t *testing.T) {
	t.Parallel()
	e := newChainEnv(t)
	sent := true
	e.facilitator.OnSettle = func(a x402.Authorization, sig string) (int, *x402.SettleResponse) {
		if sent {
			e.send(a, sig)
		}
		return http.StatusBadGateway, nil
	}
	ctx := context.Background()
	moved, _ := e.pay(t, "moved")
	if _, err := e.service.Settle(ctx, e.caller, moved); !errors.Is(err, x402.ErrUnavailable) {
		t.Fatalf("lost answer: %v", err)
	}
	// The transfer went out, but its hash was lost with the answer: once mined, the nonce's use finds it.
	e.anvil.Mine(1)
	if p, err := e.service.Settle(ctx, e.caller, moved); err != nil || p.Status != x402.Settled || len(p.TxHash) != 66 {
		t.Fatalf("settle after a lost answer: %+v %v", p, err)
	}

	sent = false
	never, _ := e.pay(t, "never")
	if _, err := e.service.Settle(ctx, e.caller, never); !errors.Is(err, x402.ErrUnavailable) {
		t.Fatalf("lost answer: %v", err)
	}
	if p, err := e.service.Settle(ctx, e.caller, never); err != nil || p.Status != x402.Settling {
		t.Fatalf("unused and still valid: %+v %v", p, err)
	}
	e.anvil.Wait(x402.MaxTimeoutSeconds + 1)
	e.anvil.Mine(1)
	if p, err := e.service.Settle(ctx, e.caller, never); err != nil || p.Status != x402.Failed || p.Failure != "authorization_expired" {
		t.Fatalf("unused and expired: %+v %v", p, err)
	}
}

func TestALostSettleAnswerIsStillFoundDaysLater(t *testing.T) {
	t.Parallel()
	e := newChainEnv(t)
	proxy := e.anvil.Proxy()
	client, err := ethclient.Dial(proxy.URL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(client.Close)
	f, err := x402.NewFacilitator(e.facilitator.URL, "", "", true)
	if err != nil {
		t.Fatal(err)
	}
	e.service = x402.NewService(e.pool, f, func(uint64) (*ethclient.Client, error) { return client, nil })
	e.facilitator.OnSettle = func(a x402.Authorization, sig string) (int, *x402.SettleResponse) {
		e.send(a, sig)
		return http.StatusBadGateway, nil
	}
	ctx := context.Background()
	id, _ := e.pay(t, "one")
	if _, err := e.service.Settle(ctx, e.caller, id); !errors.Is(err, x402.ErrUnavailable) {
		t.Fatalf("lost answer: %v", err)
	}
	e.anvil.Mine(1)
	e.anvil.Wait(x402.MaxTimeoutSeconds + 1)
	e.anvil.Mine(2500)
	// Providers refuse a log query over their block range.
	proxy.Fail(func(c chaintest.Call) chaintest.Fault {
		var q []struct{ FromBlock, ToBlock hexutil.Uint64 }
		if c.Method == "eth_getLogs" {
			raw, _ := json.Marshal(c.Params)
			if json.Unmarshal(raw, &q) != nil || q[0].ToBlock-q[0].FromBlock >= 2000 {
				return chaintest.TooManyResults
			}
		}
		return chaintest.Forward
	})
	if p, err := e.service.Settle(ctx, e.caller, id); err != nil || p.Status != x402.Settled || len(p.TxHash) != 66 {
		t.Fatalf("settle days after a lost answer: %+v %v", p, err)
	}
}

func TestANonceSpentElsewhereNeverSettles(t *testing.T) {
	t.Parallel()
	e := newChainEnv(t)
	e.facilitator.OnSettle = func(x402.Authorization, string) (int, *x402.SettleResponse) {
		return http.StatusBadGateway, nil
	}
	ctx := context.Background()
	id, a := e.pay(t, "one")
	if _, err := e.service.Settle(ctx, e.caller, id); !errors.Is(err, x402.ErrUnavailable) {
		t.Fatalf("lost answer: %v", err)
	}
	// The agent spends the same nonce on a transfer to itself before anyone sends the payment.
	elsewhere := a
	elsewhere.To, elsewhere.Value = crypto.PubkeyToAddress(e.agent.PublicKey).Hex(), "1"
	if e.send(elsewhere, e.signature(t, elsewhere)) == "" {
		t.Fatal("spend elsewhere")
	}
	e.anvil.Mine(1)
	if p, err := e.service.Settle(ctx, e.caller, id); err != nil || p.Status != x402.Failed ||
		p.Failure != "authorization_used_elsewhere" {
		t.Fatalf("settle after the nonce went elsewhere: %+v %v", p, err)
	}
}

// signature is the agent's signature on a, as its PAYMENT-SIGNATURE header carries it.
func (e chainEnv) signature(t *testing.T, a x402.Authorization) string {
	t.Helper()
	req, err := e.service.Requirements(context.Background(), e.caller, "0.01")
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := base64.StdEncoding.DecodeString(x402test.Header(t, e.agent, req[0], a))
	var signed struct{ Payload struct{ Signature string } }
	if err := json.Unmarshal(raw, &signed); err != nil {
		t.Fatal(err)
	}
	return signed.Payload.Signature
}

func TestATransferForAnotherNonceDoesNotSettle(t *testing.T) {
	t.Parallel()
	e := newChainEnv(t)
	ctx := context.Background()
	id, a := e.pay(t, "one")
	// The merchant is paid the same amount under another nonce, and this payment's nonce goes to the agent itself.
	req, _ := e.service.Requirements(ctx, e.caller, "0.01")
	other := x402test.Authorization(t, crypto.PubkeyToAddress(e.agent.PublicKey), req[0])
	paidOther := e.send(other, e.signature(t, other))
	elsewhere := a
	elsewhere.To, elsewhere.Value = crypto.PubkeyToAddress(e.agent.PublicKey).Hex(), "1"
	if paidOther == "" || e.send(elsewhere, e.signature(t, elsewhere)) == "" {
		t.Fatal("send")
	}
	e.anvil.Mine(1)
	// The facilitator names the other payment's transaction as this one's.
	e.facilitator.OnSettle = func(x402.Authorization, string) (int, *x402.SettleResponse) {
		return http.StatusInternalServerError, &x402.SettleResponse{ErrorReason: "settlement_pending", Transaction: paidOther}
	}
	if p, err := e.service.Settle(ctx, e.caller, id); err != nil || p.Status != x402.Settling {
		t.Fatalf("pending: %+v %v", p, err)
	}
	if p, err := e.service.Settle(ctx, e.caller, id); err != nil || p.Status != x402.Failed ||
		p.Failure != "authorization_used_elsewhere" {
		t.Fatalf("settle by another nonce's transfer: %+v %v", p, err)
	}
}

func TestTwoSettlesAtOnceAskTheFacilitatorOnce(t *testing.T) {
	t.Parallel()
	e := newChainEnv(t)
	e.facilitator.OnSettle = func(a x402.Authorization, sig string) (int, *x402.SettleResponse) {
		return http.StatusOK, &x402.SettleResponse{Success: true, Transaction: e.send(a, sig)}
	}
	id, _ := e.pay(t, "one")
	ctx := context.Background()
	// Hold the row until both settles wait on it, so both try to claim it at once.
	hold, err := e.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := hold.Exec(ctx, "SELECT 1 FROM x402_payments WHERE id = $1 FOR UPDATE", id); err != nil {
		t.Fatal(err)
	}
	statuses := make(chan string, 2)
	for range 2 {
		go func() {
			p, err := e.service.Settle(ctx, e.caller, id)
			if err != nil {
				statuses <- err.Error()
				return
			}
			statuses <- p.Status
		}()
	}
	for waiting := 0; waiting < 2; time.Sleep(time.Millisecond) {
		if err := e.pool.QueryRow(ctx, `SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()
			AND wait_event_type = 'Lock' AND query LIKE 'UPDATE x402_payments SET status = ''settling''%'`).
			Scan(&waiting); err != nil {
			t.Fatal(err)
		}
	}
	if err := hold.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	got := []string{<-statuses, <-statuses}
	if e.facilitator.Settled() != 1 || got[0] != x402.Settled && got[1] != x402.Settled {
		t.Fatalf("facilitator settles %d, statuses %v", e.facilitator.Settled(), got)
	}
}

func TestFacilitatorCallsCarryACDPToken(t *testing.T) {
	t.Parallel()
	fake := x402test.NewFacilitator(t, "eip155:84532")
	pub, priv, _ := ed25519.GenerateKey(rand.Reader)
	f, err := x402.NewFacilitator(fake.URL, "organizations/o/apiKeys/k", base64.StdEncoding.EncodeToString(priv), true)
	if err != nil {
		t.Fatal(err)
	}
	if networks, err := f.Supported(context.Background()); err != nil || !networks["eip155:84532"] {
		t.Fatalf("supported %v %v", networks, err)
	}
	token, ok := strings.CutPrefix(fake.Auth[0], "Bearer ")
	parts := strings.Split(token, ".")
	if !ok || len(parts) != 3 {
		t.Fatalf("Authorization %q", fake.Auth[0])
	}
	claims, _ := base64.RawURLEncoding.DecodeString(parts[1])
	sig, _ := base64.RawURLEncoding.DecodeString(parts[2])
	var c struct{ Uris []string }
	if json.Unmarshal(claims, &c) != nil || len(c.Uris) != 1 ||
		c.Uris[0] != "GET "+strings.TrimPrefix(fake.URL, "http://")+"/supported" ||
		!ed25519.Verify(pub, []byte(parts[0]+"."+parts[1]), sig) {
		t.Fatalf("token claims %s", claims)
	}
	if _, err := x402.NewService(nil, nil, nil).Requirements(context.Background(), x402.Caller{}, "0.01"); !errors.Is(err, x402.ErrUnavailable) {
		t.Fatalf("no facilitator: %v", err)
	}
}
