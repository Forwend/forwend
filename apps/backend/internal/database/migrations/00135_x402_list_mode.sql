-- The agent payments list reads one mode's page straight from the index (R-260): a profile's test payments never
-- slow its live list, or the other way round.
-- CONCURRENTLY: building it does not block writes on a live database; it can run only outside a transaction.
-- The new index is built before the old one goes, so the list always has one. A failed concurrent build leaves an
-- invalid index: it is dropped first, so a re-run builds it again.
-- +goose NO TRANSACTION
-- +goose Up
DROP INDEX CONCURRENTLY IF EXISTS x402_payments_by_mode;
CREATE INDEX CONCURRENTLY IF NOT EXISTS x402_payments_by_mode ON x402_payments (profile_id, livemode, seq DESC)
    WHERE status IN ('settling', 'settled');
DROP INDEX CONCURRENTLY IF EXISTS x402_payments_listed;

-- +goose Down
CREATE INDEX CONCURRENTLY IF NOT EXISTS x402_payments_listed ON x402_payments (profile_id, seq DESC)
    WHERE status IN ('settling', 'settled');
DROP INDEX CONCURRENTLY IF EXISTS x402_payments_by_mode;
