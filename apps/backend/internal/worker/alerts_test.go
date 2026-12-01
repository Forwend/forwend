package worker

import (
	"bytes"
	"context"
	"log/slog"
	"strings"
	"testing"

	"github.com/forwend/forwend/apps/backend/internal/database"
	"github.com/forwend/forwend/apps/backend/internal/database/databasetest"
)

func TestAlertsNameAStalledChainAndPaidMoneyNotSettled(t *testing.T) {
	ctx := context.Background()
	url := databasetest.Migrated(t, database.Migrate)
	pool, err := database.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if _, err := pool.Exec(ctx, `
		WITH c AS (INSERT INTO chains (chain_id, chain_family, name, enabled) VALUES (7, 'evm', 'stalled', true)),
		     cur AS (INSERT INTO chain_cursors (chain_id, last_scanned_block, last_finalized_block, last_finalized_time, last_scanned_time)
		            VALUES (7, 100, 100, extract(epoch FROM now())::bigint - 7200, extract(epoch FROM now())::bigint - 7200)),
		     tk AS (INSERT INTO tokens (chain_id, chain_family, contract, symbol, decimals, enabled)
		            VALUES (7, 'evm', '0x3333333333333333333333333333333333333333', 'USDC', 6, true)),
		     u AS (INSERT INTO users (privy_user_id) VALUES ('did:privy:alice') RETURNING id),
		     p AS (INSERT INTO profiles (user_id, kind) SELECT id, 'freelancer' FROM u RETURNING id)
		INSERT INTO invoices (id, profile_id, chain_id, chain_family, token_contract, amount, expires_at, settle_deadline,
		    recipient_address, receive_method, factory_address, receive_address, idempotency_key, request_hash)
		SELECT '0x' || repeat('01', 32), id, 7, 'evm', '0x3333333333333333333333333333333333333333', 5000000,
		    extract(epoch FROM now())::bigint + 600, extract(epoch FROM now())::bigint + 3600,
		    '0x1111111111111111111111111111111111111111', 'evm_create2', '0x2222222222222222222222222222222222222222',
		    $1, 'key-1', decode(repeat('00', 32), 'hex') FROM p`, receive); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO invoices (id, profile_id, chain_id, chain_family, token_contract, amount,
		    expires_at, settle_deadline, recipient_address, receive_method, factory_address, receive_address, idempotency_key, request_hash)
		SELECT '0x' || repeat('02', 32), profile_id, chain_id, chain_family, token_contract, amount,
		    extract(epoch FROM now())::bigint - 7200, extract(epoch FROM now())::bigint - 3600, recipient_address, receive_method,
		    '0xe917ce63865f8cf91a0038136e496b25ece2a54e', '0x00000000000000000000000000000000000000bb', 'key-2', request_hash
		FROM invoices`); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO invoices (id, profile_id, chain_id, chain_family, token_contract, amount,
		    expires_at, settle_deadline, recipient_address, receive_method, factory_address, receive_address, idempotency_key, request_hash)
		SELECT '0x' || repeat('03', 32), profile_id, chain_id, chain_family, token_contract, amount,
		    extract(epoch FROM now())::bigint + 86400, extract(epoch FROM now())::bigint + 3 * 86400, recipient_address, receive_method,
		    factory_address, '0x00000000000000000000000000000000000000cc', 'key-3', request_hash FROM invoices WHERE id = '0x' || repeat('01', 32)`); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO invoices (id, profile_id, chain_id, chain_family, token_contract, amount,
		    expires_at, settle_deadline, recipient_address, receive_method, factory_address, receive_address, idempotency_key, request_hash)
		SELECT '0x' || repeat('04', 32), profile_id, chain_id, chain_family, token_contract, amount,
		    extract(epoch FROM now())::bigint + 86400, extract(epoch FROM now())::bigint + 3 * 86400, recipient_address, receive_method,
		    factory_address, '0x00000000000000000000000000000000000000dd', 'key-4', request_hash FROM invoices WHERE id = '0x' || repeat('01', 32);
		UPDATE invoices SET payment_status = 'detected' WHERE id = '0x' || repeat('04', 32);
		INSERT INTO chain_transfers (chain_id, chain_family, token_contract, invoice_id, tx_hash, log_index, block_hash,
		    block_number, block_time, from_address, to_address, amount, status)
		VALUES (7, 'evm', '0x3333333333333333333333333333333333333333', '0x' || repeat('04', 32), '0x' || repeat('07', 32), 0,
		    '0x' || repeat('08', 32), 95, 1, '0x00000000000000000000000000000000000000ff', '0x00000000000000000000000000000000000000dd',
		    5000000, 'confirmed');
		WITH t AS (INSERT INTO ledger_transactions (invoice_id, kind, chain_transfer_id, created_at)
		    SELECT invoice_id, 'deposit', id, now() - interval '2 hours' FROM chain_transfers WHERE invoice_id = '0x' || repeat('04', 32)
		    RETURNING id)
		INSERT INTO ledger_entries (transaction_id, account, amount)
		SELECT id, 'receiver', 5000000 FROM t UNION ALL SELECT id, 'recipient_payable', -5000000 FROM t`); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO settlement_intents (invoice_id, created_at, wait)
		VALUES ('0x' || repeat('01', 32), now() - interval '1 hour', 'cap'), ('0x' || repeat('02', 32), now() - interval '3 hours', NULL),
		       ('0x' || repeat('03', 32), now() - interval '3 hours', 'cap')`); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO receiver_outflows (invoice_id, chain_id, receiver_address, token_contract, kind,
		    destination, amount, tx_hash, log_index, block_hash, block_number, block_time, verified_block, reconciliation_error, created_at)
		VALUES ('0x' || repeat('01', 32), 7, $1, '0x3333333333333333333333333333333333333333', 'refund',
		    '0x4444444444444444444444444444444444444444', 1, '0x' || repeat('05', 32), 0, '0x' || repeat('06', 32), 90, 1, 90,
		    'unexplained_outflow', now() - interval '1 hour')`, receive); err != nil {
		t.Fatal(err)
	}
	var logs bytes.Buffer
	defer slog.SetDefault(slog.Default())
	slog.SetDefault(slog.New(slog.NewTextHandler(&logs, nil)))
	if err := New(pool, nil, 1, nil).alert(ctx); err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"ALERT chain scan stalled", "ALERT paid invoice not settled close to its settle deadline",
		"ALERT receiver event not booked", "reason=unexplained_outflow",
		`keeps failing" invoice=0x` + strings.Repeat("04", 32)} {
		if !strings.Contains(logs.String(), want) {
			t.Fatalf("logs lack %q:\n%s", want, logs.String())
		}
	}
	if !strings.Contains(logs.String(), `ALERT paid invoice not settled past its settle deadline: only the refund authority can settle it" invoice=0x`+
		strings.Repeat("02", 32)) || !strings.Contains(logs.String(), "refundAuthority=0x3E202009C02aBc635eE83fb5c9D1eE3F10FEEa00") {
		t.Fatalf("an intent past its settle deadline does not alert naming the refund authority Safe:\n%s", logs.String())
	}
	if strings.Contains(logs.String(), strings.Repeat("03", 32)) {
		t.Fatalf("an intent waiting at the daily cap, days before its deadline, alerts:\n%s", logs.String())
	}
}

func TestAlertsNameCrossChainPaymentsThatHoldMoney(t *testing.T) {
	ctx := context.Background()
	pool, err := database.Open(ctx, databasetest.Migrated(t, database.Migrate))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if _, err := pool.Exec(ctx, `
		WITH u AS (INSERT INTO users (privy_user_id) VALUES ('did:privy:alice') RETURNING id),
		     p AS (INSERT INTO profiles (user_id, kind) SELECT id, 'freelancer' FROM u RETURNING id)
		INSERT INTO invoices (id, profile_id, chain_id, chain_family, token_contract, amount, expires_at, settle_deadline,
		    recipient_address, receive_method, factory_address, receive_address, idempotency_key, request_hash)
		SELECT '0x' || lpad(n::text, 64, '0'), id, 8453, 'evm', '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', 5000000,
		    extract(epoch FROM now())::bigint + 600, extract(epoch FROM now())::bigint + 3600,
		    '0x1111111111111111111111111111111111111111', 'evm_create2', '0x2222222222222222222222222222222222222222',
		    '0x' || lpad(n::text, 40, '0'), 'key-' || n, decode(repeat('00', 32), 'hex') FROM p, generate_series(1, 9) n;
		INSERT INTO chain_transfers (chain_id, chain_family, token_contract, invoice_id, tx_hash, log_index, block_hash,
		    block_number, block_time, from_address, to_address, amount, status)
		VALUES (8453, 'evm', '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', '0x' || lpad('1', 64, '0'), '0x' || repeat('0b', 32), 0,
		    '0x' || repeat('08', 32), 95, 1, '0x00000000000000000000000000000000000000ff', '0x' || lpad('1', 40, '0'),
		    5000000, 'confirmed');
		INSERT INTO crosschain_quotes (invoice_id, option_id, origin_asset, refund_to, deposit_address, amount_in,
		    min_amount_in, amount_out, time_estimate, shown_until, deadline, signed, status, deposit_seen_at, converted_at,
		    destination_txs, created_at)
		SELECT '0x' || lpad(n::text, 64, '0'), '0x' || lpad(n::text, 64, '0'), 'nep141:x', 'x', a, 1, 1, 1, 0, now() - d,
		    now() - d, '{}', s, seen, conv, txs, now() - d
		FROM (VALUES ('failed-addr', 'FAILED', interval '1 hour', now(), NULL::timestamptz, '[]'::jsonb, 2),
		             ('stuck-addr', 'PROCESSING', interval '2 hours', now(), NULL, '[]', 3),
		             ('lost-addr', 'SUCCESS', interval '2 hours', now(), now() - interval '1 hour', '[{"hash": "0xffff"}]', 4),
		             ('booked-addr', 'SUCCESS', interval '2 hours', now(), now() - interval '1 hour',
		              jsonb_build_array(jsonb_build_object('hash', upper('0x' || repeat('0b', 32)))), 1),
		             ('unpaid-addr', 'PENDING_DEPOSIT', interval '3 hours', NULL, NULL, '[]', 5),
		             -- just inside each window: not yet an hour past the deadline, delivered under 30 minutes ago
		             ('soon-stuck-addr', 'PROCESSING', interval '50 minutes', now(), NULL, '[]', 6),
		             ('returned-addr', 'REFUNDED', interval '50 minutes', now(), NULL, '[]', 6),
		             ('soon-lost-addr', 'SUCCESS', interval '50 minutes', now(), now() - interval '20 minutes', '[{"hash": "0xeeee"}]', 7),
		             ('old-failed-addr', 'FAILED', interval '8 days', now(), NULL, '[]', 8),
		             ('twice-a-addr', 'PROCESSING', interval '10 minutes', now(), NULL, '[]', 9),
		             ('twice-b-addr', 'SUCCESS', interval '10 minutes', now(), now(), '[]', 9))
		     AS q (a, s, d, seen, conv, txs, n)`); err != nil {
		t.Fatal(err)
	}
	ids := map[string]string{}
	rows, err := pool.Query(ctx, "SELECT deposit_address, id::text FROM crosschain_quotes")
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var a, id string
		if err := rows.Scan(&a, &id); err != nil {
			t.Fatal(err)
		}
		ids[a] = id
	}
	rows.Close()
	var logs bytes.Buffer
	defer slog.SetDefault(slog.Default())
	slog.SetDefault(slog.New(slog.NewTextHandler(&logs, nil)))
	if err := New(pool, nil, 1, nil).alertCrossChain(ctx); err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"ALERT cross-chain swap failed: check 1Click returned the deposit\" quote=" + ids["failed-addr"],
		"ALERT cross-chain deposit unfinished an hour past its deadline\" quote=" + ids["stuck-addr"],
		"ALERT cross-chain swap delivered, but no Base deposit with its transaction came in\" quote=" + ids["lost-addr"],
		"ALERT two cross-chain quotes of one invoice saw deposits: return the one held to its payer\" quote=" + ids["twice-a-addr"],
		"ALERT two cross-chain quotes of one invoice saw deposits: return the one held to its payer\" quote=" + ids["twice-b-addr"]} {
		if !strings.Contains(logs.String(), want) {
			t.Fatalf("logs lack %q:\n%s", want, logs.String())
		}
	}
	for _, quiet := range []string{"booked-addr", "unpaid-addr", "old-failed-addr", "soon-stuck-addr", "returned-addr",
		"soon-lost-addr"} {
		if strings.Contains(logs.String(), ids[quiet]) {
			t.Fatalf("%s alerts:\n%s", quiet, logs.String())
		}
	}
}

func TestCrossChainAlertsEndAndTheNewestComeFirst(t *testing.T) {
	ctx := context.Background()
	pool, err := database.Open(ctx, databasetest.Migrated(t, database.Migrate))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if _, err := pool.Exec(ctx, `
		WITH u AS (INSERT INTO users (privy_user_id) VALUES ('did:privy:alice') RETURNING id),
		     p AS (INSERT INTO profiles (user_id, kind) SELECT id, 'freelancer' FROM u RETURNING id)
		INSERT INTO invoices (id, profile_id, chain_id, chain_family, token_contract, amount, expires_at, settle_deadline,
		    recipient_address, receive_method, factory_address, receive_address, idempotency_key, request_hash)
		SELECT '0x' || lpad(n::text, 64, '0'), id, 8453, 'evm', '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', 5000000,
		    extract(epoch FROM now())::bigint + 600, extract(epoch FROM now())::bigint + 3600,
		    '0x1111111111111111111111111111111111111111', 'evm_create2', '0x2222222222222222222222222222222222222222',
		    '0x' || lpad(n::text, 40, '0'), 'key-' || n, decode(repeat('00', 32), 'hex') FROM p, generate_series(1, 23) n;
		INSERT INTO chain_transfers (chain_id, chain_family, token_contract, invoice_id, tx_hash, log_index, block_hash,
		    block_number, block_time, from_address, to_address, amount, status)
		VALUES (8453, 'evm', '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', '0x' || lpad('1', 64, '0'), '0x' || repeat('0b', 32), 0,
		    '0x' || repeat('08', 32), 95, 1, '0x00000000000000000000000000000000000000ff', '0x' || lpad('1', 40, '0'),
		    5000000, 'confirmed');
		INSERT INTO crosschain_quotes (invoice_id, option_id, origin_asset, refund_to, deposit_address, amount_in,
		    min_amount_in, amount_out, time_estimate, shown_until, deadline, signed, status, deposit_seen_at, converted_at,
		    destination_txs, created_at, next_check_at)
		SELECT '0x' || lpad(n::text, 64, '0'), '0x' || lpad(n::text, 64, '0'), 'nep141:x', 'x', a, 1, 1, 5000000, 0,
		    now() - d, now() - d, '{}', s, now() - d, conv, '[{"hash": "0xffff"}]'::jsonb, now() - d, NULL::timestamptz
		FROM (VALUES ('other-form-addr', 'SUCCESS', interval '2 hours', now() - interval '1 hour', 1),
		             ('new-failed-addr', 'FAILED', interval '1 hour', NULL, 2),
		             ('week-old-addr', 'SUCCESS', interval '8 days', now() - interval '8 days', 3)) AS q (a, s, d, conv, n)
		UNION ALL
		SELECT '0x' || lpad(n::text, 64, '0'), '0x' || lpad(n::text, 64, '0'), 'nep141:x', 'x', 'lost-' || n, 1, 1, 5000000, 0,
		    now() - interval '3 days', now() - interval '3 days', '{}', 'SUCCESS', now() - interval '3 days',
		    now() - interval '3 days', '[{"hash": "0xffff"}]', now() - interval '3 days', NULL
		FROM generate_series(4, 23) n`); err != nil {
		t.Fatal(err)
	}
	ids := map[string]string{}
	rows, err := pool.Query(ctx, "SELECT deposit_address, id::text FROM crosschain_quotes")
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var a, id string
		if err := rows.Scan(&a, &id); err != nil {
			t.Fatal(err)
		}
		ids[a] = id
	}
	rows.Close()
	var logs bytes.Buffer
	defer slog.SetDefault(slog.Default())
	slog.SetDefault(slog.New(slog.NewTextHandler(&logs, nil)))
	if err := New(pool, nil, 1, nil).alertCrossChain(ctx); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(logs.String(), ids["new-failed-addr"]) {
		t.Fatalf("the newest alert is missing:\n%s", logs.String())
	}
	for _, quiet := range []string{"other-form-addr", "week-old-addr"} {
		if strings.Contains(logs.String(), ids[quiet]) {
			t.Fatalf("%s alerts:\n%s", quiet, logs.String())
		}
	}
}

func TestAlertsNameAHaltedChain(t *testing.T) {
	ctx := context.Background()
	pool, err := database.Open(ctx, databasetest.Migrated(t, database.Migrate))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if _, err := pool.Exec(ctx, `
		WITH c AS (INSERT INTO chains (chain_id, chain_family, name, enabled) VALUES (7, 'evm', 'halted', true))
		INSERT INTO chain_cursors (chain_id, last_scanned_block, last_finalized_block, last_finalized_time, last_scanned_time,
		    last_finalized_hash, halted_at)
		VALUES (7, 100, 100, extract(epoch FROM now())::bigint, extract(epoch FROM now())::bigint, '0x' || repeat('aa', 32),
		    now() - interval '1 minute')`); err != nil {
		t.Fatal(err)
	}
	var logs bytes.Buffer
	defer slog.SetDefault(slog.Default())
	slog.SetDefault(slog.New(slog.NewTextHandler(&logs, nil)))
	for range 2 {
		if err := New(pool, nil, 1, nil).alert(ctx); err != nil {
			t.Fatal(err)
		}
	}
	if got := strings.Count(logs.String(), `ALERT chain halted: it rolled back below its confirmed head" chain=7`); got != 2 {
		t.Fatalf("%d halted alerts in two rounds, want 2:\n%s", got, logs.String())
	}
}
