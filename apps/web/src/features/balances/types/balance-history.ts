import type { z } from "zod";
import type { HISTORY_FIELDS, HISTORY_RANGES } from "@/features/balances/constants/balance-history";
import type { balanceHistorySchema } from "@/features/balances/schemas/balances";

export type BalanceHistory = z.infer<typeof balanceHistorySchema>;

export type HistoryRange = keyof typeof HISTORY_RANGES;

export type HistoryField = (typeof HISTORY_FIELDS)[keyof typeof HISTORY_FIELDS];

export interface HistorySeries {
  dates: Date[];
  values: bigint[];
}
