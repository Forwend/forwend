-- Agent payments with x402 (R-260, D-129). A token takes x402 payments only with the EIP-712 domain its EIP-3009
-- signatures use, read from each USDC contract's name() and version(). A payment goes from the agent's wallet to the
-- profile wallet in one transfer that the facilitator sends; Forwend never holds it.

-- +goose Up
ALTER TABLE tokens ADD COLUMN eip3009_name text, ADD COLUMN eip3009_version text,
    ADD CONSTRAINT tokens_eip3009_check CHECK ((eip3009_name IS NULL) = (eip3009_version IS NULL));
UPDATE tokens SET eip3009_name = 'USD Coin', eip3009_version = '2'
WHERE (chain_id, contract) IN ((8453, '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913'),
    (42161, '0xaf88d065e77c8cc2239327c5edb3a432268e5831'), (421614, '0x75faf114eafb1bdbe2f0316df893fd58ce46aa4d'));
UPDATE tokens SET eip3009_name = 'USDC', eip3009_version = '2'
WHERE chain_id = 84532 AND contract = '0x036cbd53842c5426634e7929541ec2318f3dcf7e';

CREATE TABLE x402_payments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    seq bigint GENERATED ALWAYS AS IDENTITY UNIQUE, -- list order and cursor
    profile_id uuid NOT NULL REFERENCES profiles (id),
    store_id uuid, -- a store key's store
    livemode boolean NOT NULL,
    chain_id bigint NOT NULL,
    token_contract text NOT NULL,
    payer text NOT NULL CHECK (payer ~ '^0x[0-9a-f]{40}$'),
    pay_to text NOT NULL CHECK (pay_to ~ '^0x[0-9a-f]{40}$'),
    amount numeric(78, 0) NOT NULL CHECK (amount > 0),
    nonce text NOT NULL CHECK (nonce ~ '^0x[0-9a-f]{64}$'),
    resource text NOT NULL CHECK (char_length(resource) BETWEEN 1 AND 2048),
    description text NOT NULL CHECK (char_length(description) <= 500),
    -- What the facilitator settles: the agent's signed payload and the requirements Forwend checked it against.
    payload jsonb NOT NULL,
    requirements jsonb NOT NULL,
    -- settling: the facilitator was asked to send the transfer; the chain decides settled or failed.
    status text NOT NULL CHECK (status IN ('verified', 'settling', 'settled', 'failed')),
    tx_hash text CHECK (tx_hash ~ '^0x[0-9a-f]{64}$'),
    failure text CHECK (char_length(failure) <= 200),
    idempotency_key text NOT NULL,
    request_hash bytea NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    settled_at timestamptz,
    FOREIGN KEY (chain_id, token_contract) REFERENCES tokens (chain_id, contract),
    FOREIGN KEY (store_id, profile_id) REFERENCES stores (id, profile_id),
    -- One signature pays once: EIP-3009 nonces are per payer and token.
    UNIQUE (chain_id, token_contract, payer, nonce),
    UNIQUE (profile_id, idempotency_key),
    -- A transfer found only by its used nonce, after the facilitator's answer was lost, has no tx_hash.
    CHECK ((status = 'settled') = (settled_at IS NOT NULL))
);
CREATE INDEX x402_payments_listed ON x402_payments (profile_id, seq DESC) WHERE status IN ('settling', 'settled');

-- +goose Down
DROP TABLE x402_payments;
ALTER TABLE tokens DROP CONSTRAINT tokens_eip3009_check, DROP COLUMN eip3009_version, DROP COLUMN eip3009_name;
