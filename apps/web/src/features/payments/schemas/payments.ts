import { z } from "zod";
import { DOCUMENT_KINDS } from "@/features/invoices/constants/invoices";
import { invoiceLineSchema, optionFeesShape } from "@/features/invoices/schemas/invoices";
import { PAYMENT_SOURCES } from "@/features/payments/constants/payments";
import {
  apiTime,
  baseUnits,
  count,
  evmAddress,
  hash32,
  openEnum,
  pageOf,
} from "@/shared/schemas/api";
import type { ApiDepositStatus } from "@/shared/types/payment-state";

const signedUnits = z.string().regex(/^-?\d+$/);
/** What every payment answer carries: its label, mode, store, network and status. */
const paymentSummaryShape = {
  paymentId: hash32,
  number: count.nullable(),
  title: z.string().nullable(),
  reference: z.string().nullable(),
  livemode: z.boolean(),
  storeName: z.string().nullable(),
  chainId: count,
  symbol: z.string(),
  optionLocked: z.boolean(),
  optionCount: count,
  paymentStatus: z.string(),
  state: z.string().optional(),
  confirming: z.boolean(),
  closed: z.boolean(),
};
/** A payment as a checkout screen shows it. */
export const checkoutPaymentSchema = z.object({
  ...paymentSummaryShape,
  closesAt: apiTime,
  hostedUrl: z.url().nullable(),
  payToken: z.string().nullable().optional(), // hostedUrl's last part
  amounts: z.object({ held: signedUnits }).optional(),
});
/** What a row and the detail page show beyond the summary. */
const paymentShape = {
  source: z.enum(PAYMENT_SOURCES),
  createdAt: apiTime,
  decimals: count,
  amount: baseUnits,
  optionId: hash32,
  settlementStatus: z.string(),
  wallet: z.string().optional(),
};
export const paymentSchema = z.object({
  ...paymentSummaryShape,
  ...paymentShape,
  customerName: z.string().nullable().optional(),
  customerEmail: z.string().nullable().optional(),
  amounts: z
    .object({
      payable: signedUnits,
      held: signedUnits,
      settled: baseUnits,
      fees: baseUnits.optional(),
      refunded: baseUnits,
    })
    .optional(),
  receipts: z
    .array(
      z.object({
        optionId: hash32,
        chainId: count,
        symbol: z.string(),
        decimals: count,
        received: baseUnits,
        pending: baseUnits,
      }),
    )
    .optional(),
  crossChain: z.boolean().optional(), // a NEAR Intents deposit pays it
});
const problemAsset = z.object({ symbol: z.string(), decimals: count }).nullable();
export const paymentProblemSchema = z.object({
  code: z.string(),
  reason: z.string().nullable(),
  amount: signedUnits.nullable(),
  asset: problemAsset,
});
const crossChainTxSchema = z.object({ hash: z.string(), explorerUrl: z.string() });
export const paymentDetailSchema = checkoutPaymentSchema.extend({
  ...paymentShape,
  documentKind: z.enum(DOCUMENT_KINDS),
  storeId: z.string().nullable(),
  linkId: z.string().nullable(),
  receipts: z
    .array(
      z.object({
        optionId: hash32,
        received: baseUnits,
        pending: baseUnits,
        held: baseUnits.optional(), // booked, owed to the payer
      }),
    )
    .optional(),
  crossChain: z
    .object({
      blockchain: z.string(),
      symbol: z.string(),
      coingeckoId: z.string().nullable().optional(),
      decimals: count,
      amountIn: baseUnits,
      status: z.string(),
      deposited: baseUnits.nullable(),
      refunded: baseUnits.nullable(),
      originTxs: z.array(crossChainTxSchema),
      destinationTxs: z.array(z.object({ hash: z.string() })),
      depositSeenAt: apiTime.nullable(),
      convertedAt: apiTime.nullable(),
    })
    .nullable()
    .optional(),
  customer: z.object({ name: z.string().nullable(), email: z.string().nullable() }),
  metadata: z.record(z.string(), z.string()),
  items: z.array(invoiceLineSchema).optional(), // in the payment's own option's units
  options: z.array(
    z.object({
      optionId: hash32,
      chainId: count,
      token: evmAddress,
      symbol: z.string(),
      decimals: count,
      amount: baseUnits,
      ...optionFeesShape,
      settlementStatus: z.string(),
      amounts: z
        .object({ payable: signedUnits, settled: baseUnits, refunded: baseUnits })
        .nullable(),
      settlement: z
        .object({
          status: z.string(),
          wait: z.string().nullable(),
          signedAt: apiTime.nullable(),
          txHash: hash32.nullable(),
          receiptTxHash: hash32.nullable().optional(),
          blocksLeft: count.nullable().optional(),
          secondsLeft: count.nullable().optional(),
        })
        .nullable(),
      returns: z.array(
        z.object({ txHash: hash32, to: evmAddress, amount: baseUnits, blockTime: apiTime }),
      ),
      deposits: z.array(
        z.object({
          txHash: hash32,
          logIndex: count,
          amount: baseUnits,
          blockTime: apiTime,
          status: openEnum<ApiDepositStatus>(),
          late: z.boolean(), // after the close: held for the payer
          paid: baseUnits.nullable(), // booked to the owner; null until booked
          blocksLeft: count,
          blocksTotal: count,
          secondsLeft: count,
        }),
      ),
    }),
  ),
  problems: z.array(
    paymentProblemSchema.extend({
      action: z.string(),
      optionId: hash32.nullable(),
      endpointId: z.string().nullable(),
      eventId: z.string().nullable(),
    }),
  ),
});
export const paymentsPageSchema = pageOf(paymentSchema);
export const attentionPageSchema = pageOf(
  paymentSchema.extend({ problems: z.array(paymentProblemSchema) }),
).extend({
  webhooksTruncated: z.boolean(),
  webhooks: z.array(
    z.object({
      endpointId: z.string(),
      description: z.string(),
      failed: count,
      disabledPending: count,
    }),
  ),
});
const balancesSchema = z.object({ receiver: signedUnits, payable: signedUnits, held: signedUnits });
export const reconciliationSchema = z.object({
  snapshotAt: apiTime,
  from: apiTime,
  to: apiTime,
  assets: z.array(
    z.object({
      storeId: z.string().nullable(),
      storeName: z.string().nullable(),
      chainId: count,
      token: evmAddress,
      symbol: z.string(),
      decimals: count,
      livemode: z.boolean(),
      opening: balancesSchema,
      changes: balancesSchema,
      closing: balancesSchema,
      settled: signedUnits,
      fees: signedUnits.optional(),
      refunded: signedUnits,
      checkpointBalance: signedUnits.nullable(),
      checkpointDifference: signedUnits.nullable(),
      receiverCount: count,
      verifiedReceivers: count,
      unreconciledReceivers: count,
      pendingDeposits: count,
      unbookedDeposits: count,
      unprovedDeposits: count,
      unbookedOutflows: count,
      otherAssetMovements: count,
      policyExceptions: count,
      bookedMovements: count,
      minVerifiedBlock: count.nullable(),
      maxVerifiedBlock: count.nullable(),
      chainFinalizedBlock: count.nullable(),
      scanCurrent: z.boolean(),
    }),
  ),
});
