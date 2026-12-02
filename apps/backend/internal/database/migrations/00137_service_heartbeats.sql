-- GET /v1/status (R-262) tells a service runs by its last round: the signer, the webhooks sender and the worker's
-- email round each record theirs here. Payment detection needs none: chain_cursors.updated_at moves every scan.

-- +goose Up
CREATE TABLE service_heartbeats (
    service text PRIMARY KEY CHECK (service IN ('signer', 'webhooks', 'email')),
    seen_at timestamptz NOT NULL
);

-- +goose Down
DROP TABLE service_heartbeats;
