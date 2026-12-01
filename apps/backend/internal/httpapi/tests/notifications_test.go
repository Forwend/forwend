package tests

import (
	"net/http"
	"testing"
)

func TestNotificationsUseTheLoginEmail(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	const dave = "did:privy:dave"
	e.wallets.Lock()
	e.wallets.Emails[dave] = "Dave@Example.com"
	e.wallets.Unlock()
	if r := e.call(t, "POST", "/v1/me", dave, "", ""); r.status != http.StatusCreated {
		t.Fatalf("sign up: %d %v", r.status, r.body)
	}
	e.wallets.Lock()
	e.wallets.Emails[dave] = "changed@example.com" // read once: a later change is not read again
	e.wallets.Unlock()
	if r := e.call(t, "POST", "/v1/me", dave, "", ""); r.status != http.StatusOK {
		t.Fatalf("second load: %d %v", r.status, r.body)
	}
	e.wallets.Lock()
	reads := e.wallets.UserReads
	e.wallets.Unlock()
	if reads != 1 {
		t.Fatalf("Privy user reads %d, want 1", reads)
	}
	profile := e.call(t, "GET", "/v1/me", dave, "", "").body["profiles"].([]any)[0].(map[string]any)["profileId"].(string)
	path := "/v1/profiles/" + profile + "/notifications"

	if r := e.call(t, "GET", path, dave, "", ""); r.status != http.StatusOK || r.body["email"] != true ||
		r.body["address"] != "dave@example.com" {
		t.Fatalf("GET: %d %v, want on and the login email", r.status, r.body)
	}
	if r := e.call(t, "PUT", path, dave, "", `{"email": false}`); r.status != http.StatusOK || r.body["email"] != false {
		t.Fatalf("PUT off: %d %v", r.status, r.body)
	}
	if r := e.call(t, "GET", path, dave, "", ""); r.body["email"] != false {
		t.Fatalf("after off: %v", r.body)
	}
	if r := e.call(t, "PUT", path, dave, "", `{"email": true, "address": "victim@example.com"}`); r.status != http.StatusBadRequest {
		t.Fatalf("an address in the body: %d %v, want 400", r.status, r.body)
	}
	if r := e.call(t, "PUT", path, dave, "", `{}`); r.status != http.StatusUnprocessableEntity {
		t.Fatalf("no email field: %d %v, want 422", r.status, r.body)
	}
	if r := e.call(t, "GET", path, "did:privy:alice", "", ""); r.status != http.StatusForbidden {
		t.Fatalf("another user's profile: %d %v, want 403", r.status, r.body)
	}
}

func TestNotificationsWithoutLoginEmail(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	const erin = "did:privy:erin"
	for range 2 {
		if r := e.call(t, "POST", "/v1/me", erin, "", ""); r.status/100 != 2 {
			t.Fatalf("load: %d %v", r.status, r.body)
		}
	}
	e.wallets.Lock()
	reads := e.wallets.UserReads
	e.wallets.Unlock()
	if reads != 1 {
		t.Fatalf("Privy user reads %d, want 1", reads)
	}
	profile := e.call(t, "GET", "/v1/me", erin, "", "").body["profiles"].([]any)[0].(map[string]any)["profileId"].(string)
	if r := e.call(t, "GET", "/v1/profiles/"+profile+"/notifications", erin, "", ""); r.status != http.StatusOK ||
		r.body["address"] != nil {
		t.Fatalf("GET: %d %v, want a null address", r.status, r.body)
	}
}

func TestANewMerchantProfileStartsWithEmailOff(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	const frank = "did:privy:frank"
	e.call(t, "POST", "/v1/me", frank, "", "")
	onboarded := e.call(t, "POST", "/v1/me/onboarding", frank, "", `{"choices": ["get_paid_by_clients", "build_integration"]}`)
	created := e.call(t, "POST", "/v1/profiles", frank, "key-1", `{"name": "Frank's shop", "kind": "merchant"}`)
	profiles := append(profilesOf(onboarded), created.body)
	if len(profiles) != 4 {
		t.Fatalf("profiles %v", profiles)
	}
	for _, p := range profiles {
		r := e.call(t, "GET", "/v1/profiles/"+p["profileId"].(string)+"/notifications", frank, "", "")
		if want := p["kind"] != "merchant"; r.status != http.StatusOK || r.body["email"] != want {
			t.Fatalf("%s profile: %d %v, want email %v", p["kind"], r.status, r.body, want)
		}
	}
}
