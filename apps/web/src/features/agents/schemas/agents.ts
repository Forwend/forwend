import { z } from "zod";
import { AGENT_PAYMENT_STATUSES } from "@/features/agents/constants/agents";
import { apiTime, baseUnits, count, evmAddress, hash32, pageOf } from "@/shared/schemas/api";

/** One way an agent can pay, as x402's PaymentRequirements. */
export const x402RequirementsSchema = z.object({
  scheme: z.literal("exact"),
  network: z.string().regex(/^eip155:\d+$/),
  amount: baseUnits,
  asset: evmAddress,
  payTo: evmAddress,
  maxTimeoutSeconds: z.number().int(),
  extra: z.object({ name: z.string(), version: z.string() }),
});

export const x402RequiredSchema = z.object({
  x402Version: z.literal(2),
  accepts: z.array(x402RequirementsSchema),
});

export const agentPaymentSchema = z.object({
  paymentId: z.guid(),
  status: z.enum(AGENT_PAYMENT_STATUSES),
  network: z.string(),
  chainId: z.number().int(),
  token: evmAddress,
  symbol: z.string(),
  decimals: z.number().int().nonnegative(),
  amount: baseUnits,
  payer: evmAddress,
  payTo: evmAddress,
  resource: z.object({ url: z.string(), description: z.string() }),
  txHash: hash32.nullable(),
  failure: z.string().nullable(),
  storeId: z.guid().nullable(),
  livemode: z.boolean(),
  createdAt: apiTime,
  settledAt: apiTime.nullable(),
});

export const agentPaymentsPageSchema = pageOf(agentPaymentSchema);

/** Settled agent payments per token, by chain and contract. */
const agentTotalsSchema = z.array(
  z.object({
    chainId: count,
    token: evmAddress,
    decimals: count,
    payments: count,
    amount: baseUnits,
  }),
);

export const agentSummarySchema = z.object({
  periods: z.array(z.object({ days: count, payments: count, amounts: agentTotalsSchema })),
  routes: z.array(
    z.object({
      url: z.string(),
      description: z.string(),
      payments: count,
      amounts: agentTotalsSchema,
    }),
  ),
});
