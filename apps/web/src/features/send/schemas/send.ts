import { z } from "zod";
import {
  FEE_PAYERS,
  SEND_FAILURES,
  SEND_STATUSES,
  SEND_WARNINGS,
} from "@/features/send/constants/send";
import { apiTime, baseUnits, count, evmAddress } from "@/shared/schemas/api";

const networkFeeSchema = z.object({ amount: baseUnits, paidBy: z.enum(FEE_PAYERS) });

export const sendFeeSchema = z.object({ amount: baseUnits });

export const sendSchema = z.object({
  sendId: z.guid(),
  chainId: count,
  token: evmAddress,
  symbol: z.string(),
  decimals: count,
  from: evmAddress,
  to: evmAddress,
  amount: baseUnits,
  status: z.enum(SEND_STATUSES),
  final: z.boolean(), // its block can no longer change
  txHash: z.string().nullable(),
  failure: z.enum(SEND_FAILURES).nullable(),
  networkFee: networkFeeSchema,
  gas: z // null unless the wallet pays its own gas
    .object({ limit: baseUnits, maxFeePerGas: baseUnits, maxPriorityFeePerGas: baseUnits })
    .nullable(),
  warnings: z.array(z.enum(SEND_WARNINGS)),
  privyRequest: z
    .object({
      url: z.string(),
      body: z.record(z.string(), z.unknown()),
      headers: z.record(z.string(), z.string()),
    })
    .optional(),
});

// A submitted send the money lists show until its transfer is recorded.
export const pendingSendSchema = z.object({
  chainId: count,
  symbol: z.string(),
  decimals: count,
  to: evmAddress,
  toProfileId: z.guid().nullable(),
  amount: baseUnits,
  txHash: z.string().nullable(),
  createdAt: apiTime,
});

export const pendingSendsSchema = z.object({ sends: z.array(pendingSendSchema) });
