import { PAYMENT_STATUS } from "@forwend/ui-web";
import type { PublicInvoice } from "@/features/invoices/types/invoices";
import type { PayStatus } from "@/features/pay/types/pay";
import type { PaymentDetail, PaymentOption } from "@/features/payments/types/payments";
import { SAMPLE_INVOICE } from "@/shared/examples/sample-invoice";

// Sample data for the product previews. Every name, figure and hash is made up; each preview says it is an example.

export const SAMPLE_PROFILE = "North & Co.";

const USDC = { symbol: "USDC", decimals: 6 } as const;
const BASE = 8453;
const ARBITRUM = 42161;
const BASE_USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const ARBITRUM_USDC = "0xaf88d065e77c8cc2239327c5edb3a432268e5831";
const hash = (c: string) => `0x${c.repeat(64)}`;

export const SAMPLE_DOCUMENT = {
  issued: "2026-12-01",
  due: "2026-12-31",
  from: { name: SAMPLE_PROFILE, lines: ["Rua das Flores 12", "Lisbon, Portugal"] },
  to: { name: SAMPLE_INVOICE.client, lines: ["billing@brightline.example"] },
  lines: [
    { description: "Design system and components", quantity: "1", unitPrice: 900_000000n },
    { description: "Landing page", quantity: "1", unitPrice: 350_000000n },
  ],
} as const;

/** One payment link with a fixed price, and the purchases it took. */
export const SAMPLE_LINK = {
  title: "Logo design",
  amountUsd: "450.00",
  purchases: [
    { who: "Mara Ilić", status: PAYMENT_STATUS.paid },
    { who: "Studio Nine", status: PAYMENT_STATUS.paid },
    { who: "Jon Park", status: PAYMENT_STATUS.confirming },
  ],
  each: 450_000000n,
} as const;

/** A hosted checkout for an order, before the customer picks how to pay. */
export const SAMPLE_CHECKOUT = {
  invoice: {
    number: null,
    documentKind: "none",
    issuer: { name: SAMPLE_PROFILE },
    senderName: null,
    brand: null,
    livemode: true,
    chainId: BASE,
    amount: "89000000",
    networkFee: "0",
    platformFee: "0",
    feesPaidBy: "owner",
    options: [
      { optionId: hash("1"), chainId: BASE, token: BASE_USDC, symbol: "USDC" },
      { optionId: hash("2"), chainId: ARBITRUM, token: ARBITRUM_USDC, symbol: "USDC" },
    ],
  } as unknown as PublicInvoice,
  pay: {
    state: "waiting",
    delayed: false,
    closed: false,
    canSend: true,
    received: 0n,
    remaining: 89_000000n,
    late: 0n,
  } as PayStatus,
  token: USDC,
  picked: hash("1"),
} as const;

/** A server creating a checkout, and the signed events its webhook endpoint received. */
export const SAMPLE_WEBHOOK = {
  code: `await forwend.invoices.create(
  { amountUsd: "89.00" },
  { idempotencyKey: "order-1042" },
);`,
  events: ["invoice.detected", "invoice.paid", "invoice.settled"],
} as const;

/** A personal profile's receive address, and a friend paying back. */
export const SAMPLE_RECEIVE = {
  chainId: BASE,
  address: "0x5a1e7d2c9b0f4e3a8d6c1b2e9f0a3d4c5b6e7f81",
  from: "Sam Lee",
  amount: 40_000000n,
} as const;

/** Agents that paid a priced route. */
export const SAMPLE_AGENT_PAYMENTS = [
  { id: "a", route: "GET /api/weather", amount: 10000n },
  { id: "b", route: "GET /api/weather", amount: 10000n },
] as const;

// Paid with ETH on Arbitrum through NEAR Intents, arrived as USDC on Base, in the wallet.
const option = {
  optionId: hash("a"),
  chainId: BASE,
  token: BASE_USDC,
  symbol: "USDC",
  decimals: 6,
  amount: "1250000000",
  networkFee: "60000",
  platformFee: "0",
  feesPaidBy: "owner",
  settlementStatus: "settled",
  amounts: { payable: "0", settled: "1249940000", refunded: "0" },
  settlement: {
    status: "confirmed",
    wait: null,
    signedAt: "2026-12-09T14:16:00Z",
    txHash: hash("5"),
  },
  returns: [],
  deposits: [
    {
      txHash: hash("9"),
      logIndex: 0,
      amount: "1250000000",
      blockTime: "2026-12-09T14:15:00Z",
      status: "confirmed",
      late: false,
      paid: "1250000000",
      blocksLeft: 0,
      blocksTotal: 12,
      secondsLeft: 0,
    },
  ],
} as unknown as PaymentOption;

export const SAMPLE_JOURNEY = {
  paymentId: hash("a"),
  optionId: hash("a"),
  optionLocked: true,
  optionCount: 1,
  symbol: "USDC",
  decimals: 6,
  amount: "1250000000",
  paymentStatus: "paid",
  settlementStatus: "settled",
  closed: true,
  createdAt: "2026-12-09T14:11:00Z",
  closesAt: "2026-12-10T14:11:00Z",
  options: [option],
  receipts: [{ optionId: hash("a"), received: "1250000000", pending: "0" }],
  crossChain: {
    blockchain: "arb",
    symbol: "ETH",
    decimals: 18,
    amountIn: "357200000000000000",
    deposited: "357200000000000000",
    refunded: null,
    status: "SUCCESS",
    originTxs: [{ hash: hash("7"), explorerUrl: `https://arbiscan.io/tx/${hash("7")}` }],
    destinationTxs: [{ hash: hash("9") }],
    depositSeenAt: "2026-12-09T14:14:00Z",
    convertedAt: "2026-12-09T14:15:00Z",
  },
} as unknown as PaymentDetail;

/** The merchant overview in the showcase. */
export const DASHBOARD = {
  profile: SAMPLE_PROFILE,
  balance: "18,734.20",
  change: "1,250.00",
  pending: {
    total: "1,789.00",
    parts: [
      { label: "Moving to wallet", amount: "1,250.00", share: 70, dot: "bg-ink" },
      { label: "Confirming", amount: "450.00", share: 25, dot: "bg-muted" },
      { label: "Partially paid", amount: "89.00", share: 5, dot: "bg-subtle" },
    ],
  },
  received: {
    // US cents a day; the card's figure is their sum.
    days: [
      0n,
      21000n,
      0n,
      0n,
      26000n,
      0n,
      18000n,
      0n,
      0n,
      33000n,
      0n,
      24000n,
      0n,
      0n,
      29000n,
      0n,
      35000n,
      0n,
      0n,
      27000n,
      0n,
      31000n,
      0n,
      0n,
      38000n,
      0n,
      29000n,
      30000n,
      33000n,
      58000n,
    ],
    sent: "600.00",
  },
  assets: [
    { symbol: "USDC", amount: "16,980.00", share: 91, dot: "bg-ink" },
    { symbol: "OUSD", amount: "1,754.20", share: 9, dot: "bg-muted" },
  ],
  ranges: ["1W", "1M", "3M", "1Y"],
  unpaid: [
    { client: "Bob Ltd", detail: "12 days late", amount: "3,000.00" },
    { client: "Studio Nine", detail: "Partially paid", amount: "240.00" },
  ],
  latest: [
    {
      title: "INV-0012",
      detail: "Alex Morgan",
      amount: "1,250.00",
      status: PAYMENT_STATUS.paid,
    },
    {
      title: "Logo design",
      detail: "Payment link",
      amount: "450.00",
      status: PAYMENT_STATUS.confirming,
    },
  ],
} as const;
