import { z } from "zod";
import { apiTime, baseUnits, count, evmAddress } from "@/shared/schemas/api";

export const tokenBalanceSchema = z.object({
  chainId: count,
  token: evmAddress,
  symbol: z.string(),
  decimals: count,
  wallet: baseUnits.nullable(), // null when unread
  pending: baseUnits,
  held: baseUnits,
  settling: baseUnits.optional(), // pending = settling + confirming + partial
  confirming: baseUnits.optional(),
  partial: baseUnits.optional(),
  sendable: z.boolean().optional(),
});

export const balancesSchema = z.object({ tokens: z.array(tokenBalanceSchema) });

export const tokenHistorySchema = z.object({
  chainId: count,
  token: evmAddress,
  decimals: count,
  balances: z.array(baseUnits).nullable(),
  received: z.array(baseUnits).nullable(),
  sent: z.array(baseUnits).nullable(),
});

export const balanceHistorySchema = z.object({
  points: z.array(z.object({ at: apiTime })),
  tokens: z.array(tokenHistorySchema),
  transfersIn: count, // incoming transfers in the range, as the transactions list shows them
  transfersInMore: z.boolean(), // only the newest were counted: at least transfersIn
});
