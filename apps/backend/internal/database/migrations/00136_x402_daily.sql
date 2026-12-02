-- The AI agents page sums agent payments per UTC day (R-261): one row per profile, mode, store, day, token and route.
-- A trigger adds each payment as it becomes settled, on every path that settles one, so the sums read a few rows
-- per day whatever the volume. A settled payment never changes again.
-- A route is the resource without its query and fragment: they are the agent's input, one per payment at worst.

-- +goose Up
CREATE TABLE x402_daily (
    profile_id uuid NOT NULL REFERENCES profiles (id),
    livemode boolean NOT NULL,
    day date NOT NULL,
    store_id uuid,
    chain_id bigint NOT NULL,
    token_contract text NOT NULL,
    resource text NOT NULL, -- the route: no query or fragment
    description text NOT NULL, -- the newest payment's
    payments bigint NOT NULL CHECK (payments > 0),
    amount numeric(78, 0) NOT NULL CHECK (amount > 0),
    CONSTRAINT x402_daily_key UNIQUE NULLS NOT DISTINCT
        (profile_id, livemode, day, store_id, chain_id, token_contract, resource)
);

-- +goose StatementBegin
CREATE FUNCTION x402_daily_add() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO x402_daily AS d (profile_id, livemode, day, store_id, chain_id, token_contract, resource, description,
        payments, amount)
    VALUES (NEW.profile_id, NEW.livemode, (NEW.settled_at AT TIME ZONE 'UTC')::date, NEW.store_id, NEW.chain_id,
        NEW.token_contract, regexp_replace(NEW.resource, '[?#].*$', ''), NEW.description, 1, NEW.amount)
    ON CONFLICT ON CONSTRAINT x402_daily_key DO UPDATE
        SET payments = d.payments + 1, amount = d.amount + excluded.amount, description = excluded.description;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER x402_daily_add AFTER UPDATE OF status ON x402_payments
    FOR EACH ROW WHEN (new.status = 'settled' AND old.status <> 'settled') EXECUTE FUNCTION x402_daily_add();

INSERT INTO x402_daily (profile_id, livemode, day, store_id, chain_id, token_contract, resource, description, payments,
    amount)
SELECT profile_id, livemode, (settled_at AT TIME ZONE 'UTC')::date, store_id, chain_id, token_contract,
    regexp_replace(resource, '[?#].*$', ''), (array_agg(description ORDER BY seq DESC))[1], count(*), sum(amount)
FROM x402_payments WHERE status = 'settled'
GROUP BY profile_id, livemode, (settled_at AT TIME ZONE 'UTC')::date, store_id, chain_id, token_contract,
    regexp_replace(resource, '[?#].*$', '');

-- +goose Down
DROP TRIGGER x402_daily_add ON x402_payments;
DROP FUNCTION x402_daily_add();
DROP TABLE x402_daily;
