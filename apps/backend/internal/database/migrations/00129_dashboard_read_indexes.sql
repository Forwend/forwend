-- Lookups the polled dashboard routes make for every row they list. Without these indexes each lookup reads the whole
-- table, so every user's poll grows with all users' ledger and sends.
-- CONCURRENTLY: building them does not block writes on a live database; it can run only outside a transaction.
-- A failed concurrent build leaves an invalid index: each one is dropped first, so a re-run builds it again.
-- +goose NO TRANSACTION
-- +goose Up
-- A transfer's deposit bookings (ledger.DepositKindsSQL): activity's held and merchant parts, payment deposits.
-- It also serves lookups of deposit and reopen alone, so it replaces ledger_transactions_transfer_allocations.
DROP INDEX CONCURRENTLY IF EXISTS ledger_transactions_transfer_deposits;
CREATE INDEX CONCURRENTLY IF NOT EXISTS ledger_transactions_transfer_deposits ON ledger_transactions (chain_transfer_id)
    WHERE kind IN ('deposit', 'reopen', 'chosen');
DROP INDEX CONCURRENTLY IF EXISTS ledger_transactions_transfer_allocations;
-- A wallet's sends: the transactions list leaves out the network fees a send paid.
DROP INDEX CONCURRENTLY IF EXISTS sends_wallet;
CREATE INDEX CONCURRENTLY IF NOT EXISTS sends_wallet ON sends (from_address, chain_id);

-- +goose Down
DROP INDEX CONCURRENTLY IF EXISTS sends_wallet;
DROP INDEX CONCURRENTLY IF EXISTS ledger_transactions_transfer_allocations;
CREATE INDEX CONCURRENTLY IF NOT EXISTS ledger_transactions_transfer_allocations ON ledger_transactions (chain_transfer_id)
    WHERE kind IN ('deposit', 'reopen');
DROP INDEX CONCURRENTLY IF EXISTS ledger_transactions_transfer_deposits;
