-- Each chain names the head its deposits confirm at (D-45, R-259): safe on Base, Arbitrum and their testnets, where a
-- block is safe once its batch is on Ethereum; finalized on Tempo and Arc.
-- cleared_at: when an operator last cleared a halt. Rows confirmed before it were reviewed then, so a transaction of
-- one mined again in another block is skipped, not taken for a new rollback.

-- +goose Up
ALTER TABLE chains ADD COLUMN confirm_tag text NOT NULL DEFAULT 'finalized' CHECK (confirm_tag IN ('finalized', 'safe'));
UPDATE chains SET confirm_tag = 'safe' WHERE chain_id IN (8453, 84532, 42161, 421614);
ALTER TABLE chain_cursors ADD COLUMN cleared_at timestamptz;

-- +goose Down
ALTER TABLE chain_cursors DROP COLUMN cleared_at;
ALTER TABLE chains DROP COLUMN confirm_tag;
