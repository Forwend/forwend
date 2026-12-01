package tests

import (
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/history"
	"github.com/forwend/forwend/apps/backend/internal/history/historytest"
)

func TestOwnerReadsTheInvoiceHistory(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	id := e.post(t, "did:privy:alice", e.aliceProfile, "key-1", basicBody).body["invoiceId"].(string)
	hash := "0x" + strings.Repeat("ab", 32)
	e.exec(t, `INSERT INTO history_events (invoice_id, kind, actor, data) VALUES ($1, 'invoice.held', 'system', $2)`,
		id, `{"option": "`+id+`", "amount": "5", "txHash": "`+hash+`"}`)
	r := e.call(t, "POST", "/v1/profiles/"+e.aliceProfile+"/invoices/"+id+"/cancel", "did:privy:alice", "", "")
	if r.status != http.StatusOK {
		t.Fatalf("cancel: %d %v", r.status, r.body)
	}
	rows := func(history []any) []any {
		t.Helper()
		var got []any
		for _, row := range history {
			h := row.(map[string]any)
			if h["at"] == nil || h["id"] == nil {
				t.Fatalf("row %v has no time or id", h)
			}
			delete(h, "at")
			delete(h, "id")
			got = append(got, h)
		}
		return got
	}
	none := func(kind, actor string) map[string]any {
		return map[string]any{"kind": kind, "actor": actor, "step": nil, "field": nil, "from": nil, "to": nil,
			"until": nil, "related": nil}
	}
	want := []any{none("invoice.canceled", "owner"), none("invoice.held", "system"), none("invoice.created", "owner")}
	if got := rows(e.aliceInvoice(t, id).body["history"].([]any)); !reflect.DeepEqual(got, want) {
		t.Fatalf("history %v, want newest first %v", got, want)
	}
	// A webhook carries each row's money too.
	for _, row := range want {
		row := row.(map[string]any)
		row["optionId"], row["amount"], row["asset"], row["txHash"] = nil, nil, nil, nil
	}
	held := want[1].(map[string]any)
	held["optionId"], held["amount"], held["txHash"] = id, "5", hash
	events := e.call(t, "GET", "/v1/profiles/"+e.aliceProfile+"/webhook-events?type=invoice.canceled", "did:privy:alice",
		"", "").body["items"].([]any)
	delivered := events[0].(map[string]any)["data"].(map[string]any)["invoice"].(map[string]any)["history"].([]any)
	if got := rows(delivered); !reflect.DeepEqual(got, want) {
		t.Fatalf("webhook history %v, want %v", got, want)
	}
	if _, ok := e.get(t, id).body["history"]; ok {
		t.Fatal("the public read lists the history")
	}
}

func TestSettingChangesAreInTheHistory(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	const alice = "did:privy:alice"
	due := time.Now().UTC().AddDate(0, 2, 0).Format(time.DateOnly)
	id := e.post(t, alice, e.aliceProfile, "key-1", `{"chainId": 84532, "token": "`+usdc+`", "amount": "5000000",
		"dueDate": "`+due+`", "client": {"email": "ap@bob.example"}, "repeat": {}}`).body["invoiceId"].(string)
	owned := "/v1/profiles/" + e.aliceProfile + "/invoices/" + id
	for _, on := range []string{"true", "true", "false", "true"} {
		if r := e.call(t, "PUT", owned+"/reminders", alice, "", `{"on": `+on+`}`); r.status != http.StatusNoContent {
			t.Fatalf("reminders %s: %d %v", on, r.status, r.body)
		}
	}
	var token string
	if err := e.pool.QueryRow(t.Context(), "SELECT stop_token FROM invoice_reminders WHERE invoice_id = $1", id).
		Scan(&token); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if r := e.call(t, "POST", "/v1/reminders/"+token+"/stop", "", "", ""); r.status != http.StatusOK {
			t.Fatalf("stop link: %d %v", r.status, r.body)
		}
		if r := e.call(t, "POST", owned+"/repeat/stop", alice, "", ""); r.status != http.StatusNoContent {
			t.Fatalf("stop repeating: %d %v", r.status, r.body)
		}
	}
	var got []string
	for _, row := range e.call(t, "GET", owned, alice, "", "").body["history"].([]any) {
		h := row.(map[string]any)
		got = append(got, h["kind"].(string)+" "+h["actor"].(string))
	}
	want := []string{"repeat.stopped owner", "reminders.stopped payer", "reminders.on owner", "reminders.off owner",
		"reminders.on owner", "invoice.created owner"}
	if !slices.Equal(got, want) {
		t.Fatalf("history %q, want newest first %q", got, want)
	}
}

func TestFirstReminderChangesAtOnceAreBothInTheHistory(t *testing.T) {
	t.Parallel()
	e := invoiceAPI(t)
	const alice = "did:privy:alice"
	due := time.Now().UTC().AddDate(0, 2, 0).Format(time.DateOnly)
	id := e.post(t, alice, e.aliceProfile, "key-1", `{"chainId": 84532, "token": "`+usdc+`", "amount": "5000000",
		"dueDate": "`+due+`", "client": {"email": "ap@bob.example"}}`).body["invoiceId"].(string)
	// A first Reminders on, as SetReminders makes it, still open while the off below starts.
	on, err := e.pool.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer on.Rollback(t.Context())
	if _, err := on.Exec(t.Context(), "SELECT 1 FROM invoices WHERE id = $1 FOR NO KEY UPDATE", id); err != nil {
		t.Fatal(err)
	}
	if _, err := on.Exec(t.Context(), `INSERT INTO invoice_reminders (invoice_id, enabled, stop_token)
		VALUES ($1, true, $2)`, id, strings.Repeat("cd", 32)); err != nil {
		t.Fatal(err)
	}
	if err := history.Add(t.Context(), on, id, history.RemindersOn, history.Owner, history.Data{}); err != nil {
		t.Fatal(err)
	}
	off := make(chan reply)
	go func() {
		off <- e.call(t, "PUT", "/v1/profiles/"+e.aliceProfile+"/invoices/"+id+"/reminders", alice, "", `{"on": false}`)
	}()
	time.Sleep(300 * time.Millisecond)
	if err := on.Commit(t.Context()); err != nil {
		t.Fatal(err)
	}
	if r := <-off; r.status != http.StatusNoContent {
		t.Fatalf("reminders off: %d %v", r.status, r.body)
	}
	if r := e.aliceInvoice(t, id); r.body["reminders"].(map[string]any)["on"] != false {
		t.Fatalf("after reminders off: %v", r.body["reminders"])
	}
	if got, want := historytest.Events(t, e.pool, id), []string{"invoice.created by owner", "reminders.on by owner",
		"reminders.off by owner"}; !slices.Equal(got, want) {
		t.Fatalf("history %q, want %q", got, want)
	}
}
