package tests

import (
	"net/http"
	"strings"
	"testing"

	"github.com/forwend/forwend/apps/backend/internal/invoice"
)

func TestARecordIsFoundOnlyInThePersonsOwnProfiles(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	const alice, bob, dev, admin = "did:privy:alice", "did:privy:bob", "did:privy:erin", "did:privy:dave"
	const linkID, client = "eeeeeeee-0000-4000-8000-000000000066", "aaaaaaaa-0000-4000-8000-000000000001"
	shop := e.merchant(t)
	first := storeIDs(t, e, shop)[0]
	base := "/v1/profiles/" + shop
	for path, body := range map[string]string{
		"/stores/" + storeB:  `{"name": "Pro shop", "defaultExpiresIn": 3600}`,
		"/clients/" + client: `{"name": "Acme"}`,
	} {
		if r := e.call(t, "PUT", base+path, alice, "", body); r.status >= http.StatusBadRequest {
			t.Fatalf("PUT %s: %d %v", path, r.status, r.body)
		}
	}
	// Erin is a Developer of the second store only.
	e.exec(t, `WITH u AS (INSERT INTO users (privy_user_id) VALUES ('did:privy:erin'), ('did:privy:dave') RETURNING id,
		    privy_user_id),
		m AS (INSERT INTO profile_members (profile_id, user_id, role)
		      SELECT $1, id, CASE privy_user_id WHEN 'did:privy:dave' THEN 'admin' ELSE 'developer' END FROM u)
		INSERT INTO member_stores (profile_id, user_id, store_id)
		SELECT $1, id, $2 FROM u WHERE privy_user_id = 'did:privy:erin'`, shop, storeB)
	made := func(profile, key, body string) string {
		t.Helper()
		r := e.post(t, alice, profile, key, `{"chainId": 84532, "token": "`+usdc+`", "amount": "1000000"`+body+`}`)
		if r.status != http.StatusCreated {
			t.Fatalf("invoice: %d %v", r.status, r.body)
		}
		return r.body["invoiceId"].(string)
	}
	inFirst, inSecond := made(shop, "key-1", ""), made(shop, "key-2", `, "storeId": "`+storeB+`"`)
	saveLink(t, e, alice, base+"/links/"+linkID, `{"storeId": "`+first+`", "title": "Course", "amountUsd": "20"}`)
	bought, _, err := invoice.NewService(e.pool).Create(t.Context(), shop, "link-1", invoice.Request{ChainID: 84532,
		Token: usdc, Amount: "20000000", StoreID: first, Caller: invoice.Caller{LinkID: linkID}})
	if err != nil {
		t.Fatal(err)
	}
	job := e.call(t, "POST", "/v1/profiles/"+e.aliceProfile+"/jobs", alice, "job", jobBody)
	jobID, _ := job.body["jobId"].(string)
	if jobID == "" {
		t.Fatalf("job: %d %v", job.status, job.body)
	}
	// The other mode's records are found too: that is what the app offers to switch to.
	e.exec(t, "UPDATE chains SET enabled = true WHERE chain_id = 8453")
	e.exec(t, "UPDATE profiles SET livemode = true WHERE id = $1", shop)

	const test, none, missing = `false`, `null`, ""
	for _, c := range []struct{ record, user, profile, livemode string }{
		{"invoices/" + inFirst, alice, shop, test},
		{"invoices/" + inFirst, admin, shop, test},
		{"invoices/0x" + strings.ToUpper(inFirst[2:]), alice, shop, test},
		{"invoices/" + inFirst[2:], alice, missing, ""},
		{"invoices/" + inFirst, dev, missing, ""},
		{"invoices/" + inSecond, dev, shop, test},
		{"invoices/" + inFirst, bob, missing, ""},
		{"payments/" + inFirst, alice, shop, test},
		{"payments/" + bought.ID, alice, shop, test},
		{"payments/" + bought.ID, dev, missing, ""},
		{"invoices/" + bought.ID, alice, missing, ""}, // a payment without an invoice has no invoice page
		{"links/" + linkID, alice, shop, test},
		{"links/" + linkID, dev, missing, ""},
		{"links/" + linkID, bob, missing, ""},
		{"stores/" + first, alice, shop, none},
		{"stores/" + first, dev, missing, ""},
		{"stores/" + storeB, dev, shop, none},
		{"clients/" + client, admin, shop, none},
		{"clients/" + client, dev, missing, ""},
		{"clients/" + client, bob, missing, ""},
		{"jobs/" + jobID, alice, e.aliceProfile, test},
		{"jobs/" + jobID, admin, missing, ""},
		{"jobs/" + inFirst, alice, missing, ""},
		{"links/not-an-id", alice, missing, ""},
		{"links/" + strings.ToUpper(linkID), alice, missing, ""}, // the link's own read refuses it too
		{"users/" + linkID, alice, missing, ""},
	} {
		r := e.call(t, "GET", "/v1/records/"+c.record, c.user, "", "")
		if c.profile == missing {
			if r.status != http.StatusNotFound || errorCode(r) != "record_not_found" {
				t.Errorf("%s as %s: %d %v, want 404", c.record, c.user, r.status, r.body)
			}
			continue
		}
		if r.status != http.StatusOK || r.body["profileId"] != c.profile || jsonNumber(r.body["livemode"]) != c.livemode {
			t.Errorf("%s as %s: %d %v, want %s %s", c.record, c.user, r.status, r.body, c.profile, c.livemode)
		}
	}
	key := e.call(t, "POST", base+"/keys", alice, "", `{"name": "Shop", "storeId": "`+first+`", "scopes": ["invoices.read"]}`)
	if secret, _ := key.body["secret"].(string); key.status != http.StatusCreated ||
		e.withKey(t, "GET", "/v1/records/invoices/"+inFirst, secret, "").status != http.StatusUnauthorized {
		t.Errorf("a secret API key finds a record; key: %d", key.status)
	}
	if r := e.call(t, "GET", "/v1/records/invoices/"+inFirst, "", "", ""); r.status != http.StatusUnauthorized {
		t.Errorf("signed out: %d %v", r.status, r.body)
	}
}
