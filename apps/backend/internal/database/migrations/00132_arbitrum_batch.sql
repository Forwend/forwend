-- Arbitrum and Arbitrum Sepolia confirm at the higher of safe and the highest judged block whose batch has 12 Ethereum
-- confirmations (D-45, R-259).

-- +goose Up
ALTER TABLE chains DROP CONSTRAINT chains_confirm_tag_check,
    ADD CONSTRAINT chains_confirm_tag_check CHECK (confirm_tag IN ('finalized', 'safe', 'arbitrum_batch'));
UPDATE chains SET confirm_tag = 'arbitrum_batch' WHERE chain_id IN (42161, 421614);

-- +goose Down
UPDATE chains SET confirm_tag = 'safe' WHERE chain_id IN (42161, 421614);
ALTER TABLE chains DROP CONSTRAINT chains_confirm_tag_check,
    ADD CONSTRAINT chains_confirm_tag_check CHECK (confirm_tag IN ('finalized', 'safe'));
