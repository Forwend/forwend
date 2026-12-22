import { LIVE_QUERY, REFRESH_MS, SLOW_LIVE_QUERY } from "@/shared/config/refresh";

export const BALANCE_FIELDS = {
  wallet: "wallet",
  pending: "pending",
  held: "held",
  settling: "settling",
  confirming: "confirming",
  partial: "partial",
  notFinal: "notFinal",
} as const;

// A page that opens again shows the last balance at once, and reads a new one when it is older than a poll.
const REOPENED = { refetchOnMountOrArgChange: REFRESH_MS / 1000 } as const;

export const BALANCES_QUERY = { ...LIVE_QUERY, ...REOPENED } as const;
export const BALANCE_HISTORY_QUERY = { ...SLOW_LIVE_QUERY, ...REOPENED } as const;

export const BALANCES_KEEP_S = 60 * 60;
