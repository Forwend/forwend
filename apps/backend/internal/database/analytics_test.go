package database

import (
	"context"
	"database/sql"
	"io/fs"
	"testing"

	"github.com/forwend/forwend/apps/backend/internal/database/databasetest"
	"github.com/pressly/goose/v3"
)

// The sums the migration makes from existing payments are the ones the triggers made as each was created and paid.
func TestAnalyticsSumsForExistingPayments(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	conn, err := sql.Open("pgx", databasetest.New(t))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	files, err := fs.Sub(migrations, "migrations")
	if err != nil {
		t.Fatal(err)
	}
	provider, err := goose.NewProvider(goose.DialectPostgres, conn, files)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := provider.UpTo(ctx, 142); err != nil {
		t.Fatal(err)
	}
	const usdc = "0x036cbd53842c5426634e7929541ec2318f3dcf7e"
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := conn.ExecContext(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	var profile string
	if err := conn.QueryRowContext(ctx, `
		WITH c AS (INSERT INTO chains (chain_id, chain_family, name) VALUES (84532, 'evm', 'base-sepolia') ON CONFLICT (chain_id) DO NOTHING),
		     tk AS (INSERT INTO tokens (chain_id, chain_family, contract, symbol, decimals) VALUES (84532, 'evm', $1, 'USDC', 6),
		            (84532, 'evm', '0x' || repeat('33', 20), 'EURC', 6)),
		     u AS (INSERT INTO users (privy_user_id) VALUES ('did:privy:1') RETURNING id)
		INSERT INTO profiles (user_id, kind) SELECT id, 'merchant' FROM u RETURNING id::text`, usdc).Scan(&profile); err != nil {
		t.Fatal(err)
	}
	add := func(n int, main any, token string) {
		t.Helper()
		exec(`INSERT INTO invoices (id, main_id, profile_id, store_id, chain_id, chain_family, token_contract, amount,
			    expires_at, settle_deadline, recipient_address, receive_method, factory_address, receive_address,
			    idempotency_key, request_hash)
			SELECT '0x' || lpad($1::int::text, 64, '0'), '0x' || lpad($2::int::text, 64, '0'), $3, s.id, 84532, 'evm', $4,
			    $1::int * 100, 1900000000, 1900086400, '0x' || repeat('11', 20), 'evm_create2', '0x' || repeat('22', 20),
			    '0x' || lpad($1::int::text, 40, '0'), coalesce($2::int, $1::int)::text, decode(repeat('00', 32), 'hex')
			FROM stores s WHERE s.profile_id = $3`, n, main, profile, token)
	}
	pay := func(n int) {
		t.Helper()
		exec("UPDATE invoices SET payment_status = 'paid' WHERE id = '0x' || lpad($1::int::text, 64, '0')", n)
	}
	add(1, nil, usdc)
	add(2, 1, "0x3333333333333333333333333333333333333333")
	exec("UPDATE invoices SET chosen_id = '0x' || lpad('2', 64, '0') WHERE id = '0x' || lpad('1', 64, '0')")
	pay(2)
	pay(1) // its receiver settled money held for the payer: no second sale, and never a failed booking
	add(3, nil, usdc)
	pay(3)
	add(4, nil, usdc) // never paid
	sums := func() string {
		t.Helper()
		var out string
		if err := conn.QueryRowContext(ctx, `SELECT (SELECT string_agg(d::text, ' ' ORDER BY d::text) FROM payments_daily d)
			|| ' ' || (SELECT string_agg(d::text, ' ' ORDER BY d::text) FROM payments_started_daily d)
			|| ' ' || (SELECT string_agg(h::text, ' ' ORDER BY h::text) FROM payments_hourly h)`).Scan(&out); err != nil {
			t.Fatal(err)
		}
		return out
	}
	var rows, started, paid int
	if err := conn.QueryRowContext(ctx, `SELECT (SELECT count(*) FROM payments_daily WHERE payments = 1 AND amount IN (200, 300)), started, paid
		FROM payments_started_daily`).Scan(&rows, &started, &paid); err != nil || rows != 2 || started != 3 || paid != 2 {
		t.Fatalf("triggers: %d sums, %d started, %d paid, %v", rows, started, paid, err)
	}
	byTriggers := sums()
	if _, err := provider.DownTo(ctx, 140); err != nil {
		t.Fatal(err)
	}
	if _, err := provider.UpTo(ctx, 142); err != nil {
		t.Fatal(err)
	}
	if again := sums(); again != byTriggers {
		t.Fatalf("sums\n got %s\nwant %s", again, byTriggers)
	}

	// A payment from before the migration counts on the day its history says it became paid.
	exec("INSERT INTO history_events (at, invoice_id, kind, actor) VALUES (now() - interval '2 days', '0x' || lpad('3', 64, '0'), 'invoice.paid', 'system')")
	if _, err := provider.DownTo(ctx, 140); err != nil {
		t.Fatal(err)
	}
	if _, err := provider.UpTo(ctx, 142); err != nil {
		t.Fatal(err)
	}
	var daysAgo int
	if err := conn.QueryRowContext(ctx, "SELECT (now() AT TIME ZONE 'UTC')::date - day FROM payments_daily WHERE amount = 300").Scan(&daysAgo); err != nil || daysAgo != 2 {
		t.Fatalf("the payment counts %d days ago, %v", daysAgo, err)
	}
	if err := conn.QueryRowContext(ctx, `SELECT count(*) FROM payments_hourly h JOIN history_events e
		ON (h.day, h.hour) = ((e.at AT TIME ZONE 'UTC')::date, extract(hour FROM e.at AT TIME ZONE 'UTC'))`).Scan(&rows); err != nil || rows != 1 {
		t.Fatalf("%d hours match the history, %v", rows, err)
	}
}
