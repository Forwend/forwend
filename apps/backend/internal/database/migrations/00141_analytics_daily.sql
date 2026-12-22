-- Analytics reads payments summed per UTC day (R-266, D-131), so its cost doesn't grow with volume, as x402_daily does.
-- payments_daily counts each payment on the day it became paid; payments_started_daily counts it on the day it was
-- made, with whether it is paid by now, so the paid rate can't pass 100%.
-- The triggers are deferred to commit: creating a payment and booking money take the profile's row in different
-- orders, so a sum's row lock taken earlier could deadlock them, and would be held while an RPC is read.

-- +goose Up
-- The ledger takes an invoice before its profile, so the migration does too.
LOCK TABLE invoices IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE payments_daily (
    profile_id uuid NOT NULL REFERENCES profiles (id),
    livemode boolean NOT NULL,
    day date NOT NULL,
    store_id uuid,
    source text NOT NULL CHECK (source IN ('invoice', 'checkout', 'request', 'payment_link')),
    link_id uuid,
    chain_id bigint NOT NULL,
    token_contract text NOT NULL,
    payments bigint NOT NULL CHECK (payments > 0),
    amount numeric(78, 0) NOT NULL CHECK (amount > 0),
    CONSTRAINT payments_daily_key UNIQUE NULLS NOT DISTINCT
        (profile_id, livemode, day, store_id, source, link_id, chain_id, token_contract)
);

CREATE TABLE payments_started_daily (
    profile_id uuid NOT NULL REFERENCES profiles (id),
    livemode boolean NOT NULL,
    day date NOT NULL,
    store_id uuid,
    started bigint NOT NULL CHECK (started > 0),
    paid bigint NOT NULL DEFAULT 0, -- no upper check: a sum must never fail the booking it counts
    CONSTRAINT payments_started_daily_key UNIQUE NULLS NOT DISTINCT (profile_id, livemode, day, store_id)
);

-- +goose StatementBegin
CREATE FUNCTION payments_started_daily_add() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO payments_started_daily AS d (profile_id, livemode, day, store_id, started)
    SELECT NEW.profile_id, c.livemode, (NEW.created_at AT TIME ZONE 'UTC')::date, NEW.store_id, 1
    FROM chains c WHERE c.chain_id = NEW.chain_id
    ON CONFLICT ON CONSTRAINT payments_started_daily_key DO UPDATE SET started = d.started + 1;
    RETURN NULL;
END;
$$;

-- An option becomes paid on its own row; the main row has the purpose, link and creation time. Only the option the
-- invoice shows is a sale: another one becomes paid when its receiver settles money held for the payer.
CREATE FUNCTION payments_daily_add() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO payments_daily AS d (profile_id, livemode, day, store_id, source, link_id, chain_id, token_contract,
        payments, amount)
    SELECT m.profile_id, c.livemode, (now() AT TIME ZONE 'UTC')::date, m.store_id,
        CASE WHEN m.link_id IS NOT NULL THEN 'payment_link' ELSE m.purpose END, m.link_id, NEW.chain_id,
        NEW.token_contract, 1, NEW.amount
    FROM invoices m, chains c WHERE m.id = coalesce(NEW.main_id, NEW.id) AND coalesce(m.chosen_id, m.id) = NEW.id
        AND c.chain_id = NEW.chain_id
    ON CONFLICT ON CONSTRAINT payments_daily_key DO UPDATE
        SET payments = d.payments + 1, amount = d.amount + excluded.amount;
    UPDATE payments_started_daily d SET paid = d.paid + 1
    FROM invoices m, chains c
    WHERE m.id = coalesce(NEW.main_id, NEW.id) AND coalesce(m.chosen_id, m.id) = NEW.id
        AND c.chain_id = NEW.chain_id AND d.profile_id = m.profile_id
        AND d.livemode = c.livemode AND d.day = (m.created_at AT TIME ZONE 'UTC')::date
        AND d.store_id IS NOT DISTINCT FROM m.store_id;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

CREATE CONSTRAINT TRIGGER payments_started_daily_add AFTER INSERT ON invoices DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW WHEN (NEW.main_id IS NULL) EXECUTE FUNCTION payments_started_daily_add();
CREATE CONSTRAINT TRIGGER payments_daily_add AFTER UPDATE OF payment_status ON invoices DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW WHEN (NEW.payment_status = 'paid' AND OLD.payment_status <> 'paid')
    EXECUTE FUNCTION payments_daily_add();

-- One read of the paid options: the day each became paid is its invoice's history row.
CREATE TEMPORARY TABLE paid_payments ON COMMIT DROP AS
SELECT m.id AS main_id, m.profile_id, c.livemode, m.store_id, m.purpose, m.link_id, o.chain_id, o.token_contract, o.amount,
    coalesce((SELECT min(h.at) FROM history_events h WHERE h.invoice_id = m.id AND h.kind = 'invoice.paid'),
        o.created_at) AS paid_at
FROM invoices o JOIN invoices m ON m.id = coalesce(o.main_id, o.id) JOIN chains c ON c.chain_id = o.chain_id
WHERE o.payment_status = 'paid' AND coalesce(m.chosen_id, m.id) = o.id;

INSERT INTO payments_daily (profile_id, livemode, day, store_id, source, link_id, chain_id, token_contract, payments, amount)
SELECT profile_id, livemode, (paid_at AT TIME ZONE 'UTC')::date, store_id,
    CASE WHEN link_id IS NOT NULL THEN 'payment_link' ELSE purpose END, link_id, chain_id, token_contract, count(*),
    sum(amount)
FROM paid_payments GROUP BY 1, 2, 3, 4, 5, 6, 7, 8;

INSERT INTO payments_started_daily (profile_id, livemode, day, store_id, started, paid)
SELECT i.profile_id, c.livemode, (i.created_at AT TIME ZONE 'UTC')::date, i.store_id, count(*), count(p.main_id)
FROM invoices i JOIN chains c ON c.chain_id = i.chain_id LEFT JOIN paid_payments p ON p.main_id = i.id
WHERE i.main_id IS NULL GROUP BY 1, 2, 3, 4;

-- +goose Down
DROP TRIGGER payments_daily_add ON invoices;
DROP TRIGGER payments_started_daily_add ON invoices;
DROP FUNCTION payments_daily_add();
DROP FUNCTION payments_started_daily_add();
DROP TABLE payments_started_daily;
DROP TABLE payments_daily;
