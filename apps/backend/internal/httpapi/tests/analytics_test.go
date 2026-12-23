package tests

import (
	"net/http"
	"strings"
	"testing"

	"github.com/forwend/forwend/apps/backend/internal/invoice"
)

// analyticsRows writes a report's list as "key payments volume share change", so a test reads them at a glance.
func analyticsRows(r reply, list, key string) string {
	var out []string
	items, _ := r.body[list].([]any)
	for _, v := range items {
		m := v.(map[string]any)
		out = append(out, strings.Join([]string{jsonNumber(m[key]), jsonNumber(m["payments"]), jsonNumber(m["volumeUsd"]),
			jsonNumber(m["shareBasisPoints"]), jsonNumber(m["changeBasisPoints"])}, " "))
	}
	return strings.ReplaceAll(strings.Join(out, ", "), `"`, "")
}

func TestAnalyticsAddsUpPaymentsByProfileAndStore(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	const alice, erin, agentLink = "did:privy:alice", "did:privy:erin", "eeeeeeee-0000-4000-8000-000000000066"
	shop := e.merchant(t)
	first := storeIDs(t, e, shop)[0]
	base := "/v1/profiles/" + shop
	if r := e.call(t, "PUT", base+"/stores/"+storeB, alice, "", `{"name": "Pro shop", "defaultExpiresIn": 3600}`); r.status != http.StatusNoContent {
		t.Fatalf("PUT store: %d %v", r.status, r.body)
	}
	e.exec(t, `INSERT INTO coin_prices (coin_id, usd, source_updated_at, fetched_at) VALUES ('usd-coin', 0.9, now(), now())`)
	e.exec(t, `INSERT INTO tokens (chain_id, chain_family, contract, symbol, decimals, enabled)
		VALUES (84532, 'evm', '0x3333333333333333333333333333333333333333', 'EURC', 2, true)`)
	e.exec(t, `WITH u AS (INSERT INTO users (privy_user_id) VALUES ($2) RETURNING id),
		m AS (INSERT INTO profile_members (profile_id, user_id, role) SELECT $1, id, 'developer' FROM u)
		INSERT INTO member_stores (profile_id, user_id, store_id) SELECT $1, id, $3 FROM u`, shop, erin, storeB)

	n := 0
	invoiceOf := func(profile, store, units string) string {
		t.Helper()
		n++
		body := `{"chainId": 84532, "token": "` + usdc + `", "amount": "` + units + `"`
		if store != "" {
			body += `, "storeId": "` + store + `"`
		}
		made := e.post(t, alice, profile, "key-"+jsonNumber(n), body+"}")
		if made.status != http.StatusCreated {
			t.Fatalf("invoice: %d %v", made.status, made.body)
		}
		return made.body["invoiceId"].(string)
	}
	paid := func(id string) {
		t.Helper()
		e.exec(t, "UPDATE invoices SET payment_status = 'paid' WHERE id = $1", id)
	}

	// Ten days ago, the week before the last one: 10 USDC paid of 2 payments.
	paid(invoiceOf(shop, first, "10000000"))
	invoiceOf(shop, first, "3000000")
	e.exec(t, "UPDATE payments_daily SET day = day - 10")
	e.exec(t, "UPDATE payments_started_daily SET day = day - 10")
	e.exec(t, "UPDATE payments_hourly SET day = day - 10")
	// Today: 15 in the first store, 5 of 2 payments in the second, 20 by a link, an agent's cent, 7 as a freelancer.
	paid(invoiceOf(shop, first, "15000000"))
	paid(invoiceOf(shop, storeB, "5000000"))
	invoiceOf(shop, storeB, "1000000")
	saveLink(t, e, alice, base+"/links/"+agentLink, `{"storeId": "`+first+`", "title": "Course", "amountUsd": "20"}`)
	bought, _, err := invoice.NewService(e.pool).Create(t.Context(), shop, "link-1", invoice.Request{ChainID: 84532,
		Token: usdc, Amount: "20000000", StoreID: first, Caller: invoice.Caller{LinkID: agentLink}})
	if err != nil {
		t.Fatal(err)
	}
	paid(bought.ID)
	e.exec(t, `INSERT INTO x402_payments (profile_id, livemode, chain_id, token_contract, payer, pay_to, amount, nonce,
		    resource, description, payload, requirements, status, idempotency_key, request_hash)
		VALUES ($1, false, 84532, $2, '0x00000000000000000000000000000000000000aa', $3, 10000, '0x' || repeat('1', 64),
		    'https://api.example/weather', 'Weather', '{}', '{}', 'settling', 'agent-1', '\x00')`, shop, usdc,
		strings.ToLower(aliceWallet))
	e.exec(t, "UPDATE x402_payments SET status = 'settled', settled_at = now()")
	paid(invoiceOf(e.aliceProfile, "", "7000000"))

	week := e.call(t, "GET", base+"/analytics?range=1w", alice, "", "")
	if week.status != http.StatusOK {
		t.Fatalf("a week: %d %v", week.status, week.body)
	}
	for name, want := range map[string]string{
		// 40.01 USDC at 0.9 is 36.009 USD, cut to the cent.
		"figures": `{"averageUsd":"9.00","paidBasisPoints":7500,"payments":4,"started":4,"startedPaid":3,"volumeUsd":"36.00"}`,
		"change":  `{"average":0,"paid":2500,"payments":30000,"volume":30000}`,
	} {
		if got := jsonNumber(week.body[name]); got != want {
			t.Errorf("%s\n got %s\nwant %s", name, got, want)
		}
	}
	for _, c := range []struct{ list, key, want string }{
		{"stores", "name", "Alice Shop 2 31.50 8750 25000, Pro shop 1 4.50 1250 null, null 1 0.00 0 null"},
		{"sources", "source", "invoice 2 18.00 5000 10000, payment_link 1 18.00 5000 null, agent 1 0.00 0 null"},
		{"tokens", "symbol", "USDC 4 36.00 10000 30000"},
		{"links", "title", "Course 1 18.00 5000 null"},
		{"profiles", "profileId", ""},
	} {
		if got := analyticsRows(week, c.list, c.key); got != c.want {
			t.Errorf("%s\n got %s\nwant %s", c.list, got, c.want)
		}
	}
	series := week.body["series"].([]any)
	last, fourth := series[6].(map[string]any), series[3].(map[string]any)
	if len(series) != 7 || last["volumeUsd"] != "36.00" || last["beforeUsd"] != "0.00" || fourth["beforeUsd"] != "9.00" ||
		fourth["volumeUsd"] != "0.00" {
		t.Errorf("series %v", series)
	}
	for r, points := range map[string]int{"1m": 30, "3m": 13, "1y": 12} {
		got := e.call(t, "GET", base+"/analytics?range="+r, alice, "", "")
		sum := 0.0
		for _, p := range got.body["series"].([]any) {
			sum += p.(map[string]any)["payments"].(float64)
		}
		if len(got.body["series"].([]any)) != points || sum != 5 || got.body["figures"].(map[string]any)["volumeUsd"] != "45.00" {
			t.Errorf("%s: %v", r, got.body)
		}
	}

	volume := func(path, user string) string {
		t.Helper()
		r := e.call(t, "GET", path, user, "", "")
		figures, _ := r.body["figures"].(map[string]any)
		return jsonNumber(r.status) + " " + jsonNumber(figures["volumeUsd"]) + " " + jsonNumber(figures["payments"])
	}
	for _, c := range []struct{ path, user, want string }{
		{base + "/analytics?range=1w&storeId=" + strings.ToUpper(first), alice, `200 "31.50" 2`},
		{base + "/analytics?range=1w", erin, `200 "4.50" 1`},
		{base + "/analytics?range=1w&storeId=" + first, erin, `200 "0.00" 0`},
		{"/v1/analytics?range=1w&livemode=false", alice, `200 "42.30" 5`},
		{"/v1/analytics?range=1w&livemode=false", erin, `200 "4.50" 1`},
		{"/v1/analytics?range=1w&livemode=true", alice, `200 "0.00" 0`},
		{"/v1/analytics?range=1w&livemode=false", "did:privy:bob", `200 "0.00" 0`},
		{base + "/analytics?range=1w", "did:privy:bob", "403 null null"},
		{base + "/analytics", alice, "422 null null"},
		{base + "/analytics?range=1w&storeId=x", alice, "422 null null"},
		{"/v1/analytics?range=1w", alice, "422 null null"},
	} {
		if got := volume(c.path, c.user); got != c.want {
			t.Errorf("%s as %s: %s, want %s", c.path, c.user, got, c.want)
		}
	}
	all := e.call(t, "GET", "/v1/analytics?range=1w&livemode=false", alice, "", "")
	if got, want := analyticsRows(all, "profiles", "profileId"), shop+" 4 36.00 8510 30000, "+e.aliceProfile+" 1 6.30 1489 null"; got != want ||
		len(all.body["stores"].([]any))+len(all.body["links"].([]any)) != 0 {
		t.Errorf("all profiles\n got %s\nwant %s", got, want)
	}

	// Sunday 22:00 UTC is already Monday in Kyiv, in summer and winter time.
	e.exec(t, "DELETE FROM payments_hourly")
	e.exec(t, `INSERT INTO payments_hourly (profile_id, livemode, day, hour, store_id, payments)
		SELECT $1, false, d::date, v.hour, v.store_id::uuid, v.payments
		FROM generate_series((now() AT TIME ZONE 'UTC')::date - 6, (now() AT TIME ZONE 'UTC')::date, '1 day') d,
		    (VALUES (22, $2, 2), (18, $3, 1)) v (hour, store_id, payments) WHERE extract(isodow FROM d) = 7`, shop, first, storeB)
	busy := func(path, user string) string {
		t.Helper()
		r := e.call(t, "GET", path, user, "", "")
		return jsonNumber(r.status) + " " + jsonNumber(r.body["busy"])
	}
	for _, c := range []struct{ query, user, want string }{
		{"&timeZone=Europe/Kiev", alice, `200 [{"hour":0,"payments":2,"weekday":1},{"hour":20,"payments":1,"weekday":7}]`},
		{"", alice, `200 [{"hour":22,"payments":2,"weekday":7},{"hour":18,"payments":1,"weekday":7}]`},
		{"", erin, `200 [{"hour":18,"payments":1,"weekday":7}]`},
		{"&timeZone=Mars/Base", alice, "422 null"},
		{"&timeZone=Local", alice, "422 null"},
		{"&timeZone=../../etc/passwd", alice, "422 null"},
	} {
		if got := busy(base+"/analytics?range=1w"+c.query, c.user); got != c.want {
			t.Errorf("busy%s as %s\n got %s\nwant %s", c.query, c.user, got, c.want)
		}
	}

	// The payer's choice counts, through the ledger; a token without a price leaves the sum unknown, never a guess.
	choice := e.post(t, alice, e.aliceProfile, "choice", `{"amountUsd": "2.5"}`)
	options := choice.body["options"].([]any)
	e.deposit(t, options[1].(map[string]any)["optionId"].(string), "2500000")
	path := "/v1/profiles/" + e.aliceProfile + "/analytics?range=1w"
	if got := volume(path, alice); got != `200 "8.55" 2` {
		t.Fatalf("after a chosen option: %s", got)
	}
	euro := e.post(t, alice, e.aliceProfile, "euro", `{"chainId": 84532, "token": "0x3333333333333333333333333333333333333333", "amount": "500"}`)
	paid(euro.body["invoiceId"].(string))
	if got := volume(path, alice); got != "200 null 3" {
		t.Fatalf("with an unpriced token: %s", got)
	}
}
