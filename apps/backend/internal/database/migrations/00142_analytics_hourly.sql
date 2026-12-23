-- When customers pay (R-266, D-131): payments_daily's payments by the UTC hour each became paid, so a reader's time zone
-- can place them on its own weekday and hour. Agent payments are left out: a program pays at any hour.

-- +goose Up
-- The ledger takes an invoice before its profile, so the migration does too.
LOCK TABLE invoices IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE payments_hourly (
    profile_id uuid NOT NULL REFERENCES profiles (id),
    livemode boolean NOT NULL,
    day date NOT NULL,
    hour smallint NOT NULL CHECK (hour BETWEEN 0 AND 23),
    store_id uuid,
    payments bigint NOT NULL CHECK (payments > 0),
    CONSTRAINT payments_hourly_key UNIQUE NULLS NOT DISTINCT (profile_id, livemode, day, hour, store_id)
);

-- +goose StatementBegin
-- Only the option the invoice shows is a sale, as in payments_daily_add.
CREATE FUNCTION payments_hourly_add() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO payments_hourly AS h (profile_id, livemode, day, hour, store_id, payments)
    SELECT m.profile_id, c.livemode, (now() AT TIME ZONE 'UTC')::date, extract(hour FROM now() AT TIME ZONE 'UTC'),
        m.store_id, 1
    FROM invoices m, chains c WHERE m.id = coalesce(NEW.main_id, NEW.id) AND coalesce(m.chosen_id, m.id) = NEW.id
        AND c.chain_id = NEW.chain_id
    ON CONFLICT ON CONSTRAINT payments_hourly_key DO UPDATE SET payments = h.payments + 1;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

-- Deferred like payments_daily_add, for the same reason: no sum's lock is held while money is booked.
CREATE CONSTRAINT TRIGGER payments_hourly_add AFTER UPDATE OF payment_status ON invoices DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW WHEN (NEW.payment_status = 'paid' AND OLD.payment_status <> 'paid')
    EXECUTE FUNCTION payments_hourly_add();

INSERT INTO payments_hourly (profile_id, livemode, day, hour, store_id, payments)
SELECT p.profile_id, p.livemode, p.paid_at::date, extract(hour FROM p.paid_at), p.store_id, count(*)
FROM (
    SELECT m.profile_id, c.livemode, m.store_id, coalesce((SELECT min(h.at) FROM history_events h
        WHERE h.invoice_id = m.id AND h.kind = 'invoice.paid'), o.created_at) AT TIME ZONE 'UTC' AS paid_at
    FROM invoices o JOIN invoices m ON m.id = coalesce(o.main_id, o.id) JOIN chains c ON c.chain_id = o.chain_id
    WHERE o.payment_status = 'paid' AND coalesce(m.chosen_id, m.id) = o.id
) p GROUP BY 1, 2, 3, 4, 5;

-- +goose Down
DROP TRIGGER payments_hourly_add ON invoices;
DROP FUNCTION payments_hourly_add();
DROP TABLE payments_hourly;
