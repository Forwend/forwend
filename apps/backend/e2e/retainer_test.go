//go:build e2e

package e2e

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/chaintest"
)

func TestADueRetainerIsInvoicedWhileItsChainIsHalted(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	st := newStack(t, true)
	// The recorded head is past every block, so nothing clears the halt.
	if _, err := st.conn.Exec(ctx, `INSERT INTO chain_cursors (chain_id, last_scanned_block, last_scanned_time,
		last_finalized_block, last_finalized_time, halted_at) VALUES ($1, 1000000, 1, 1000000, 1, now())`,
		chaintest.ChainID); err != nil {
		t.Fatal(err)
	}
	status, first := post(t, st.api+"/v1/profiles/"+st.profile+"/invoices", st.privy, "retainer", fmt.Sprintf(
		`{"chainId": %d, "token": %q, "amount": %q, "dueDate": %q, "client": {"email": "ap@bob.example"}, "repeat": {}}`,
		chaintest.ChainID, st.token, amount, time.Now().UTC().Format(time.DateOnly)))
	if status != http.StatusCreated {
		t.Fatalf("create the first month: %d %v", status, first)
	}
	if _, err := st.conn.Exec(ctx, "UPDATE retainers SET first_due = first_due - 25"); err != nil {
		t.Fatal(err)
	}
	start(t, st.bin, "worker", st.loop)
	waitFor(t, "the second month's invoice", func() bool {
		var fee string
		return st.conn.QueryRow(ctx, `SELECT i.network_fee::text FROM retainer_invoices r JOIN invoices i ON i.id = r.invoice_id
			WHERE r.cycle > 0`).Scan(&fee) == nil && fee == fmt.Sprint(networkFee)
	})
}
