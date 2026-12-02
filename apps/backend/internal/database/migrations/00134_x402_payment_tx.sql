-- Transactions list an AI agent's x402 payment under 0.10 USD, which they hide as spam otherwise (R-260): the check
-- looks the transfer's transaction up among settled agent payments.

-- +goose Up
CREATE INDEX x402_payments_tx ON x402_payments (tx_hash) WHERE status = 'settled';

-- +goose Down
DROP INDEX x402_payments_tx;
