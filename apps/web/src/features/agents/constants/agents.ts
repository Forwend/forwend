/** Agent payments per page of the list. */
export const AGENT_PAYMENTS_PAGE_SIZE = 50;

/** The UTC days the summary sums, today included, as the API answers them. */
export const SUMMARY_DAYS = [1, 7, 30] as const;

/** The price the networks are read for: a network takes every price from 0.001 to 100 USD alike. */
export const NETWORKS_PRICE = "0.01";

export const AGENT_PAYMENT_STATUSES = ["verified", "settling", "settled", "failed"] as const;

/** The API's answer while the server has no x402 facilitator. */
export const X402_UNAVAILABLE = "x402_unavailable";
