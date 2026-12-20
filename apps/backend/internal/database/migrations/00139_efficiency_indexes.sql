-- Backend efficiency indexes (F531): partial and covering indexes for polled lists, balances, activity, webhooks,
-- reminders, retainers, sends and consolidated main-row trigram search.
-- CONCURRENTLY: building them does not block writes on a live database; it can run only outside a transaction.
-- A failed concurrent build leaves an invalid index: each one is dropped first, so a re-run builds it again.
-- +goose NO TRANSACTION
-- +goose Up
DROP INDEX CONCURRENTLY IF EXISTS invoice_balances_negative;
CREATE INDEX CONCURRENTLY IF NOT EXISTS invoice_balances_negative ON invoice_balances (invoice_id)
    WHERE receiver < 0 OR recipient_payable > 0 OR payer_held > 0;
DROP INDEX CONCURRENTLY IF EXISTS invoice_balances_held;
CREATE INDEX CONCURRENTLY IF NOT EXISTS invoice_balances_held ON invoice_balances (invoice_id)
    WHERE payer_held < 0;

DROP INDEX CONCURRENTLY IF EXISTS invoices_profile_open;
CREATE INDEX CONCURRENTLY IF NOT EXISTS invoices_profile_open ON invoices (profile_id, id)
    WHERE payment_status IN ('open', 'detected', 'partially_paid');
DROP INDEX CONCURRENTLY IF EXISTS invoices_profile_status;
CREATE INDEX CONCURRENTLY IF NOT EXISTS invoices_profile_status ON invoices (profile_id, payment_status, created_at DESC, id DESC);
DROP INDEX CONCURRENTLY IF EXISTS invoices_profile_partial;
CREATE INDEX CONCURRENTLY IF NOT EXISTS invoices_profile_partial ON invoices (profile_id)
    WHERE payment_status = 'partially_paid';
DROP INDEX CONCURRENTLY IF EXISTS invoices_profile_refund;
CREATE INDEX CONCURRENTLY IF NOT EXISTS invoices_profile_refund ON invoices (profile_id)
    WHERE refund_status IN ('held', 'refund_pending');

-- Tightened MayHoldMoneySQL: only rows that can actually owe or hold money.
DROP INDEX CONCURRENTLY IF EXISTS invoices_money_profile;
CREATE INDEX CONCURRENTLY IF NOT EXISTS invoices_money_profile ON invoices (profile_id)
    WHERE refund_status IN ('held', 'refund_pending') OR (settlement_status <> 'settled' AND payment_status IN ('detected', 'partially_paid', 'paid'));
DROP INDEX CONCURRENTLY IF EXISTS invoices_money_chain;
CREATE INDEX CONCURRENTLY IF NOT EXISTS invoices_money_chain ON invoices (chain_id, settle_deadline)
    WHERE refund_status IN ('held', 'refund_pending') OR (settlement_status <> 'settled' AND payment_status IN ('detected', 'partially_paid', 'paid'));
DROP INDEX CONCURRENTLY IF EXISTS invoices_chain_open;
CREATE INDEX CONCURRENTLY IF NOT EXISTS invoices_chain_open ON invoices (chain_id, closes_at)
    WHERE payment_status IN ('open', 'detected', 'partially_paid');

DROP INDEX CONCURRENTLY IF EXISTS receiver_outflows_policy_exception;
CREATE INDEX CONCURRENTLY IF NOT EXISTS receiver_outflows_policy_exception ON receiver_outflows (invoice_id)
    WHERE policy_exception IS NOT NULL;
DROP INDEX CONCURRENTLY IF EXISTS receiver_outflows_recovery;
CREATE INDEX CONCURRENTLY IF NOT EXISTS receiver_outflows_recovery ON receiver_outflows (invoice_id)
    WHERE kind = 'recovery';

DROP INDEX CONCURRENTLY IF EXISTS webhook_deliveries_endpoint_failed;
CREATE INDEX CONCURRENTLY IF NOT EXISTS webhook_deliveries_endpoint_failed ON webhook_deliveries (endpoint_id, updated_at, event_id)
    WHERE status = 'failed';
DROP INDEX CONCURRENTLY IF EXISTS webhook_delivery_profiles_order;
CREATE INDEX CONCURRENTLY IF NOT EXISTS webhook_delivery_profiles_order ON webhook_delivery_profiles (last_claimed_at, profile_id);

DROP INDEX CONCURRENTLY IF EXISTS chain_transfers_profile_activity;
CREATE INDEX CONCURRENTLY IF NOT EXISTS chain_transfers_profile_activity ON chain_transfers (profile_id, chain_id, deposit_at DESC, id DESC)
    WHERE status <> 'reorged';
DROP INDEX CONCURRENTLY IF EXISTS chain_transfers_profile_unbooked;
CREATE INDEX CONCURRENTLY IF NOT EXISTS chain_transfers_profile_unbooked ON chain_transfers (profile_id)
    WHERE NOT booked AND status <> 'reorged';

DROP INDEX CONCURRENTLY IF EXISTS ledger_transactions_profile_time;
CREATE INDEX CONCURRENTLY IF NOT EXISTS ledger_transactions_profile_time ON ledger_transactions (profile_id, created_at DESC, id DESC);

DROP INDEX CONCURRENTLY IF EXISTS outbox_events_profile_bell;
CREATE INDEX CONCURRENTLY IF NOT EXISTS outbox_events_profile_bell ON outbox_events (profile_id, id DESC)
    WHERE kind IN ('invoice.paid', 'invoice.settled', 'invoice.held');
DROP INDEX CONCURRENTLY IF EXISTS outbox_events_sent_key;
CREATE INDEX CONCURRENTLY IF NOT EXISTS outbox_events_sent_key ON outbox_events (profile_id, idempotency_key)
    WHERE kind = 'invoice.sent';
DROP INDEX CONCURRENTLY IF EXISTS outbox_events_settle_waiting;
CREATE INDEX CONCURRENTLY IF NOT EXISTS outbox_events_settle_waiting ON outbox_events (created_at)
    WHERE kind = 'settlement.waiting';

DROP INDEX CONCURRENTLY IF EXISTS wallet_transfers_wallet_order;
CREATE INDEX CONCURRENTLY IF NOT EXISTS wallet_transfers_wallet_order ON wallet_transfers (wallet_address, block_time DESC, id DESC)
    WHERE status <> 'reorged';

DROP INDEX CONCURRENTLY IF EXISTS sends_unsigned_approved;
CREATE INDEX CONCURRENTLY IF NOT EXISTS sends_unsigned_approved ON sends (from_address, chain_id)
    WHERE tx_hash IS NULL AND approved_at IS NOT NULL;

DROP INDEX CONCURRENTLY IF EXISTS invoice_reminders_active;
CREATE INDEX CONCURRENTLY IF NOT EXISTS invoice_reminders_active ON invoice_reminders (invoice_id)
    WHERE enabled AND stopped_at IS NULL;

DROP INDEX CONCURRENTLY IF EXISTS retainers_active;
CREATE INDEX CONCURRENTLY IF NOT EXISTS retainers_active ON retainers (id)
    WHERE stopped_at IS NULL;

DROP INDEX CONCURRENTLY IF EXISTS jobs_profile_order;
CREATE INDEX CONCURRENTLY IF NOT EXISTS jobs_profile_order ON jobs (profile_id, livemode, created_at DESC, id);

DROP INDEX CONCURRENTLY IF EXISTS clients_profile_name_id;
CREATE INDEX CONCURRENTLY IF NOT EXISTS clients_profile_name_id ON clients (profile_id, lower(name), id);

DROP INDEX CONCURRENTLY IF EXISTS invoices_link_active;
CREATE INDEX CONCURRENTLY IF NOT EXISTS invoices_link_active ON invoices (link_id)
    WHERE link_id IS NOT NULL AND main_id IS NULL AND payment_status IN ('open', 'detected', 'partially_paid');
DROP INDEX CONCURRENTLY IF EXISTS invoices_link_paid;
CREATE INDEX CONCURRENTLY IF NOT EXISTS invoices_link_paid ON invoices (link_id)
    WHERE link_id IS NOT NULL AND main_id IS NULL AND payment_status = 'paid';

-- Consolidate invoices_search and invoices_payment_search into one partial main-row GIN index.
DROP INDEX CONCURRENTLY IF EXISTS invoices_main_search;
CREATE INDEX CONCURRENTLY IF NOT EXISTS invoices_main_search ON invoices USING gin ((
    coalesce('INV-' || lpad(number::text, greatest(length(number::text), 4), '0'), '') || ' '
    || coalesce(title, '') || ' ' || coalesce(note, '') || ' ' || coalesce(client_name, '') || ' '
    || coalesce(client_email, '') || ' ' || receive_address || ' ' || coalesce(reference, '') || ' ' || id) gin_trgm_ops)
    WHERE main_id IS NULL;
DROP INDEX CONCURRENTLY IF EXISTS invoices_search;
DROP INDEX CONCURRENTLY IF EXISTS invoices_payment_search;

-- +goose Down
DROP INDEX CONCURRENTLY IF EXISTS invoices_payment_search;
CREATE INDEX CONCURRENTLY IF NOT EXISTS invoices_payment_search ON invoices USING gin ((
    coalesce(reference, '') || ' ' || coalesce(title, '') || ' ' || coalesce(client_name, '') || ' '
    || coalesce(client_email, '') || ' ' || id || ' '
    || coalesce('INV-' || lpad(number::text, greatest(length(number::text), 4), '0'), '') || ' '
    || receive_address) gin_trgm_ops);
DROP INDEX CONCURRENTLY IF EXISTS invoices_search;
CREATE INDEX CONCURRENTLY IF NOT EXISTS invoices_search ON invoices USING gin ((
    'INV-' || lpad(number::text, greatest(length(number::text), 4), '0') || ' ' || coalesce(title, '')
    || ' ' || coalesce(note, '') || ' ' || coalesce(client_name, '') || ' ' || coalesce(client_email, '') || ' '
    || receive_address || ' ' || coalesce(reference, '')) gin_trgm_ops);
DROP INDEX CONCURRENTLY IF EXISTS invoices_main_search;

DROP INDEX CONCURRENTLY IF EXISTS invoices_link_paid;
DROP INDEX CONCURRENTLY IF EXISTS invoices_link_active;
DROP INDEX CONCURRENTLY IF EXISTS clients_profile_name_id;
DROP INDEX CONCURRENTLY IF EXISTS jobs_profile_order;
DROP INDEX CONCURRENTLY IF EXISTS retainers_active;
DROP INDEX CONCURRENTLY IF EXISTS invoice_reminders_active;
DROP INDEX CONCURRENTLY IF EXISTS sends_unsigned_approved;
DROP INDEX CONCURRENTLY IF EXISTS wallet_transfers_wallet_order;
DROP INDEX CONCURRENTLY IF EXISTS outbox_events_settle_waiting;
DROP INDEX CONCURRENTLY IF EXISTS outbox_events_sent_key;
DROP INDEX CONCURRENTLY IF EXISTS outbox_events_profile_bell;
DROP INDEX CONCURRENTLY IF EXISTS ledger_transactions_profile_time;
DROP INDEX CONCURRENTLY IF EXISTS chain_transfers_profile_unbooked;
DROP INDEX CONCURRENTLY IF EXISTS chain_transfers_profile_activity;
DROP INDEX CONCURRENTLY IF EXISTS webhook_delivery_profiles_order;
DROP INDEX CONCURRENTLY IF EXISTS webhook_deliveries_endpoint_failed;
DROP INDEX CONCURRENTLY IF EXISTS receiver_outflows_recovery;
DROP INDEX CONCURRENTLY IF EXISTS receiver_outflows_policy_exception;

DROP INDEX CONCURRENTLY IF EXISTS invoices_chain_open;
CREATE INDEX CONCURRENTLY IF NOT EXISTS invoices_chain_open ON invoices (chain_id)
    WHERE payment_status IN ('open', 'detected', 'partially_paid');
DROP INDEX CONCURRENTLY IF EXISTS invoices_money_chain;
CREATE INDEX CONCURRENTLY IF NOT EXISTS invoices_money_chain ON invoices (chain_id, settle_deadline)
    WHERE refund_status IN ('held', 'refund_pending') OR settlement_status <> 'settled' AND payment_status <> 'expired';
DROP INDEX CONCURRENTLY IF EXISTS invoices_money_profile;
CREATE INDEX CONCURRENTLY IF NOT EXISTS invoices_money_profile ON invoices (profile_id)
    WHERE refund_status IN ('held', 'refund_pending') OR settlement_status <> 'settled' AND payment_status <> 'expired';

DROP INDEX CONCURRENTLY IF EXISTS invoices_profile_refund;
DROP INDEX CONCURRENTLY IF EXISTS invoices_profile_partial;
DROP INDEX CONCURRENTLY IF EXISTS invoices_profile_status;
DROP INDEX CONCURRENTLY IF EXISTS invoices_profile_open;
DROP INDEX CONCURRENTLY IF EXISTS invoice_balances_held;
DROP INDEX CONCURRENTLY IF EXISTS invoice_balances_negative;
