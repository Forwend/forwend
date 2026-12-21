-- Without a key thirdweb answers one health check batch with HTTP 429 and Retry-After 300, so it never serves. While it
-- rests, a block no other endpoint keeps can't be told from one it may hold, and recovery can't move past pruned
-- history. Turned off, not removed: a private endpoint with a key can replace it.
-- +goose Up
UPDATE rpc_endpoints SET enabled = false WHERE provider = 'thirdweb' AND tier = 'public';

-- +goose Down
UPDATE rpc_endpoints SET enabled = true WHERE provider = 'thirdweb' AND tier = 'public';
