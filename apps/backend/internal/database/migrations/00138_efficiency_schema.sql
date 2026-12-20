-- Schema support for backend efficiency (F531): running invoice balances, view join pushdown and extra columns,
-- denormalized profile keys for index-only scans, cached store logo hashes, separated payment link visit counts,
-- unlogged RPC budgets and invoice creation block hints.

-- +goose Up
-- Lock invoices first so this transaction matches ledger.Process's lock order during rolling deploys.
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS created_block bigint CHECK (created_block >= 0);

CREATE TABLE invoice_balances (
    invoice_id text PRIMARY KEY REFERENCES invoices (id),
    receiver numeric(78, 0) NOT NULL DEFAULT 0,
    recipient_payable numeric(78, 0) NOT NULL DEFAULT 0,
    payer_held numeric(78, 0) NOT NULL DEFAULT 0
);

-- +goose StatementBegin
CREATE FUNCTION invoice_balances_add() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    inv text;
BEGIN
    SELECT invoice_id INTO inv FROM ledger_transactions WHERE id = NEW.transaction_id;
    INSERT INTO invoice_balances AS b (invoice_id, receiver, recipient_payable, payer_held)
    VALUES (
        inv,
        CASE WHEN NEW.account = 'receiver' THEN NEW.amount ELSE 0 END,
        CASE WHEN NEW.account = 'recipient_payable' THEN NEW.amount ELSE 0 END,
        CASE WHEN NEW.account = 'payer_held' THEN NEW.amount ELSE 0 END
    )
    ON CONFLICT (invoice_id) DO UPDATE SET
        receiver = b.receiver + excluded.receiver,
        recipient_payable = b.recipient_payable + excluded.recipient_payable,
        payer_held = b.payer_held + excluded.payer_held;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd
CREATE TRIGGER invoice_balances_add AFTER INSERT ON ledger_entries
    FOR EACH ROW EXECUTE FUNCTION invoice_balances_add();
ALTER TABLE ledger_entries ENABLE ALWAYS TRIGGER invoice_balances_add;

INSERT INTO invoice_balances (invoice_id, receiver, recipient_payable, payer_held)
SELECT t.invoice_id,
    coalesce(sum(e.amount) FILTER (WHERE e.account = 'receiver'), 0),
    coalesce(sum(e.amount) FILTER (WHERE e.account = 'recipient_payable'), 0),
    coalesce(sum(e.amount) FILTER (WHERE e.account = 'payer_held'), 0)
FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.transaction_id
GROUP BY t.invoice_id;

CREATE OR REPLACE VIEW invoices_current AS
SELECT m.id, m.profile_id, m.number, m.title, m.note, m.due_date, m.client_name, m.client_email, m.client_address,
       m.sender_name, m.issuer_name, m.issuer_address, m.issuer_country, m.issuer_tax_id, m.issuer_email, m.created_at,
       m.receive_address AS main_receive_address, m.chosen_id, c.id AS option_id, c.chain_id, c.token_contract,
       c.amount, c.recipient_address, c.factory_address, c.receive_address, c.expires_at, c.settle_deadline,
       c.payment_status, c.settlement_status, c.refund_status, m.return_url, c.canceled_at, m.client_country,
       m.client_tax_id, m.supply_date, m.reference, m.agreed_currency, m.agreed_amount,
       m.agreed_decimals, m.agreed_date, m.pay_token, c.closes_at, c.receiver_deployed_at, m.store_id, m.link_id,
       m.purpose, m.document_kind, m.metadata, m.picked_id, c.network_fee, c.platform_fee, c.fees_paid_by
FROM invoices m JOIN invoices c ON c.id = coalesce(m.chosen_id, m.id) AND c.profile_id = m.profile_id
WHERE m.main_id IS NULL;

ALTER TABLE outbox_events
    ADD COLUMN profile_id uuid REFERENCES profiles (id),
    ADD COLUMN leased_until timestamptz;

UPDATE outbox_events e SET profile_id = coalesce(
    (SELECT i.profile_id FROM invoices i WHERE i.id = e.invoice_id),
    (SELECT j.profile_id FROM jobs j WHERE j.id = e.job_id),
    (SELECT v.profile_id FROM profile_invites v WHERE v.id = e.invite_id),
    (SELECT pw.profile_id FROM wallet_transfers w
     JOIN profile_wallets pw ON pw.chain_family = w.chain_family AND pw.address = w.wallet_address
     WHERE w.id = e.wallet_transfer_id),
    (SELECT we.profile_id FROM webhook_endpoints we WHERE we.id = e.endpoint_id)
)
WHERE e.profile_id IS NULL
  AND (e.invoice_id IS NOT NULL OR e.job_id IS NOT NULL OR e.invite_id IS NOT NULL
       OR e.wallet_transfer_id IS NOT NULL OR e.endpoint_id IS NOT NULL);

-- +goose StatementBegin
CREATE FUNCTION outbox_events_profile_fill() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.profile_id IS NULL THEN
        IF NEW.invoice_id IS NOT NULL THEN
            SELECT profile_id INTO NEW.profile_id FROM invoices WHERE id = NEW.invoice_id;
        ELSIF NEW.job_id IS NOT NULL THEN
            SELECT profile_id INTO NEW.profile_id FROM jobs WHERE id = NEW.job_id;
        ELSIF NEW.invite_id IS NOT NULL THEN
            SELECT profile_id INTO NEW.profile_id FROM profile_invites WHERE id = NEW.invite_id;
        ELSIF NEW.wallet_transfer_id IS NOT NULL THEN
            SELECT pw.profile_id INTO NEW.profile_id FROM wallet_transfers w
            JOIN profile_wallets pw ON pw.chain_family = w.chain_family AND pw.address = w.wallet_address
            WHERE w.id = NEW.wallet_transfer_id;
        ELSIF NEW.endpoint_id IS NOT NULL THEN
            SELECT profile_id INTO NEW.profile_id FROM webhook_endpoints WHERE id = NEW.endpoint_id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd
CREATE TRIGGER outbox_events_profile_fill BEFORE INSERT ON outbox_events
    FOR EACH ROW EXECUTE FUNCTION outbox_events_profile_fill();

ALTER TABLE chain_transfers ADD COLUMN profile_id uuid, ADD COLUMN deposit_at timestamptz;
-- Backfill touches booked rows too; the immutability guard is restored in the same transaction.
ALTER TABLE chain_transfers DISABLE TRIGGER chain_transfers_booked;
UPDATE chain_transfers t SET profile_id = i.profile_id,
    deposit_at = greatest(to_timestamp(t.block_time), i.created_at)
FROM invoices i WHERE i.id = t.invoice_id;
SET CONSTRAINTS ALL IMMEDIATE;
ALTER TABLE chain_transfers ENABLE ALWAYS TRIGGER chain_transfers_booked;
ALTER TABLE chain_transfers ALTER COLUMN profile_id SET NOT NULL, ALTER COLUMN deposit_at SET NOT NULL;

-- +goose StatementBegin
CREATE FUNCTION chain_transfers_meta() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    inv_profile uuid;
    inv_created timestamptz;
BEGIN
    SELECT profile_id, created_at INTO inv_profile, inv_created FROM invoices WHERE id = NEW.invoice_id;
    NEW.profile_id := inv_profile;
    NEW.deposit_at := greatest(to_timestamp(NEW.block_time), inv_created);
    RETURN NEW;
END;
$$;
-- +goose StatementEnd
CREATE TRIGGER chain_transfers_meta BEFORE INSERT OR UPDATE OF block_time ON chain_transfers
    FOR EACH ROW EXECUTE FUNCTION chain_transfers_meta();
ALTER TABLE chain_transfers ENABLE ALWAYS TRIGGER chain_transfers_meta;

ALTER TABLE ledger_transactions ADD COLUMN profile_id uuid;
-- Backfill populates existing immutable rows; the append-only guard is restored in the same transaction.
ALTER TABLE ledger_transactions DISABLE TRIGGER ledger_transactions_append_only;
UPDATE ledger_transactions t SET profile_id = i.profile_id FROM invoices i WHERE i.id = t.invoice_id;
SET CONSTRAINTS ALL IMMEDIATE;
ALTER TABLE ledger_transactions ENABLE ALWAYS TRIGGER ledger_transactions_append_only;
ALTER TABLE ledger_transactions ALTER COLUMN profile_id SET NOT NULL;

-- +goose StatementBegin
CREATE FUNCTION ledger_transactions_profile_fill() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    SELECT profile_id INTO NEW.profile_id FROM invoices WHERE id = NEW.invoice_id;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd
CREATE TRIGGER ledger_transactions_profile_fill BEFORE INSERT ON ledger_transactions
    FOR EACH ROW EXECUTE FUNCTION ledger_transactions_profile_fill();
ALTER TABLE ledger_transactions ENABLE ALWAYS TRIGGER ledger_transactions_profile_fill;

ALTER TABLE stores ADD COLUMN logo_sha256 text;
UPDATE stores SET logo_sha256 = encode(substring(sha256(logo) from 1 for 16), 'hex') WHERE logo IS NOT NULL;

-- +goose StatementBegin
CREATE FUNCTION stores_logo_hash() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.logo IS NULL THEN
        NEW.logo_sha256 := NULL;
    ELSE
        NEW.logo_sha256 := encode(substring(sha256(NEW.logo) from 1 for 16), 'hex');
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd
CREATE TRIGGER stores_logo_hash BEFORE INSERT OR UPDATE OF logo ON stores
    FOR EACH ROW EXECUTE FUNCTION stores_logo_hash();

CREATE TABLE payment_link_visits (
    link_id uuid PRIMARY KEY REFERENCES payment_links (id) ON DELETE CASCADE,
    visits bigint NOT NULL DEFAULT 0 CHECK (visits >= 0)
);
INSERT INTO payment_link_visits (link_id, visits)
SELECT id, visits FROM payment_links WHERE visits > 0;

ALTER TABLE rpc_budgets SET UNLOGGED;

-- +goose Down
ALTER TABLE invoices DROP COLUMN IF EXISTS created_block;
ALTER TABLE rpc_budgets SET LOGGED;

UPDATE payment_links l SET visits = v.visits FROM payment_link_visits v WHERE v.link_id = l.id;
DROP TABLE payment_link_visits;

DROP TRIGGER stores_logo_hash ON stores;
DROP FUNCTION stores_logo_hash();
ALTER TABLE stores DROP COLUMN logo_sha256;

DROP TRIGGER ledger_transactions_profile_fill ON ledger_transactions;
DROP FUNCTION ledger_transactions_profile_fill();
ALTER TABLE ledger_transactions DROP COLUMN profile_id;

DROP TRIGGER chain_transfers_meta ON chain_transfers;
DROP FUNCTION chain_transfers_meta();
ALTER TABLE chain_transfers DROP COLUMN deposit_at, DROP COLUMN profile_id;

DROP TRIGGER outbox_events_profile_fill ON outbox_events;
DROP FUNCTION outbox_events_profile_fill();
ALTER TABLE outbox_events DROP COLUMN leased_until, DROP COLUMN profile_id;

DROP VIEW payment_link_usage;
DROP VIEW invoices_current;
CREATE VIEW invoices_current AS
SELECT m.id, m.profile_id, m.number, m.title, m.note, m.due_date, m.client_name, m.client_email, m.client_address,
       m.sender_name, m.issuer_name, m.issuer_address, m.issuer_country, m.issuer_tax_id, m.issuer_email, m.created_at,
       m.receive_address AS main_receive_address, m.chosen_id, c.id AS option_id, c.chain_id, c.token_contract,
       c.amount, c.recipient_address, c.factory_address, c.receive_address, c.expires_at, c.settle_deadline,
       c.payment_status, c.settlement_status, c.refund_status, m.return_url, c.canceled_at, m.client_country,
       m.client_tax_id, m.supply_date, m.reference, m.agreed_currency, m.agreed_amount,
       m.agreed_decimals, m.agreed_date, m.pay_token, c.closes_at, c.receiver_deployed_at, m.store_id, m.link_id, m.purpose, m.document_kind
FROM invoices m JOIN invoices c ON c.id = coalesce(m.chosen_id, m.id)
WHERE m.main_id IS NULL;
CREATE VIEW payment_link_usage AS
SELECT l.id AS link_id, count(i.id) FILTER (WHERE i.payment_status = 'paid') AS paid,
    count(i.id) FILTER (WHERE i.payment_status IN ('detected', 'partially_paid') OR i.payment_status = 'open' AND (
        i.created_at > now() - interval '15 minutes'
        OR EXISTS (SELECT 1 FROM invoices o JOIN chain_transfers t ON t.invoice_id = o.id
            WHERE coalesce(o.main_id, o.id) = i.id AND t.status <> 'reorged')
        OR EXISTS (SELECT 1 FROM crosschain_quotes q WHERE q.invoice_id = i.id AND q.deposit_seen_at IS NOT NULL))) AS reserved
FROM payment_links l LEFT JOIN invoices_current i ON i.link_id = l.id GROUP BY l.id;

DROP TRIGGER invoice_balances_add ON ledger_entries;
DROP FUNCTION invoice_balances_add();
DROP TABLE invoice_balances;
