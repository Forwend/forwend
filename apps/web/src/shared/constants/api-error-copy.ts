/** Words for the api's error codes that mean the same on every page; keyed by `error.code`. */
export const API_ERROR_COPY: Readonly<Record<string, string>> = {
  unauthorized: "You were signed out. Sign in again, then try again.",
  forbidden: "Your role can't do this on this profile. Ask the owner or an Admin.",
  rate_limited: "Too many tries. Wait a minute, then try again.",
  billing_details_required:
    "This profile needs billing details first. Add them in Settings, or ask the owner.",
  idempotency_conflict: "This was already sent with other values. Reload the page, then try again.",
  store_not_found: "This store is gone. Reload the page and choose another.",
  network_not_ready: "This network is starting. Try again in a minute.",
  network_unavailable: "We could not reach the network. Try again in a minute.",
  network_fee_unavailable: "We could not price the network fee. Try again in a minute.",
  webhooks_not_configured: "Webhooks are off on this server.",
  webhook_queue_full: "Too many deliveries are waiting. Try again once they are sent.",
};
