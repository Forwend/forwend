-- The watcher keeps its confirmed head's block hash; the ledger and the signer read chain state at that hash (R-259).
-- A rollback below that head sets halted_at: the chain's booking and settling stop until an operator clears it.

-- +goose Up
ALTER TABLE chain_cursors ADD COLUMN last_finalized_hash text CHECK (last_finalized_hash ~ '^0x[0-9a-f]{64}$'),
    ADD COLUMN halted_at timestamptz;

-- +goose Down
ALTER TABLE chain_cursors DROP COLUMN halted_at, DROP COLUMN last_finalized_hash;
