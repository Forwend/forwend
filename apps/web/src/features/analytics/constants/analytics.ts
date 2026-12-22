export const ANALYTICS_RANGES = { week: "1w", month: "1m", quarter: "3m", year: "1y" } as const;

export const DEFAULT_ANALYTICS_RANGE = ANALYTICS_RANGES.month;

export const ANALYTICS_RANGE_OPTIONS = Object.values(ANALYTICS_RANGES).map((value) => ({
  value,
  label: value.toUpperCase(),
}));

/** The page's place in its URL; no scope and no store is the whole open profile. */
export const ANALYTICS_PARAMS = { scope: "scope", storeId: "storeId", range: "range" } as const;

/** ?scope=all: every profile in the open profile's mode. */
export const ALL_PROFILES = "all";

export const ANALYTICS_SOURCES = {
  invoice: "invoice",
  checkout: "checkout",
  request: "request",
  paymentLink: "payment_link",
  agent: "agent",
} as const;

/** Rows a breakdown shows before "Show all". */
export const BREAKDOWN_ROWS = 5;
