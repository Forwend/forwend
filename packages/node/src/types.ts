/** The invoice events a webhook carries. */
export const WEBHOOK_EVENT_TYPES = [
  "invoice.detected",
  "invoice.partially_paid",
  "invoice.paid",
  "invoice.settled",
  "invoice.expired",
  "invoice.canceled",
  "invoice.held",
  "invoice.open",
  "invoice.reopened",
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

// The values openapi.yaml lists for each status.
export const PAYMENT_STATUSES = [
  "open",
  "detected",
  "partially_paid",
  "paid",
  "expired",
  "expired_partially_paid",
  "canceled",
] as const;
export const SETTLEMENT_STATUSES = ["none", "pending", "settled"] as const;
export const REFUND_STATUSES = ["none", "held", "refund_pending", "refunded"] as const;
/** The invoice list's status filter. */
export const LIST_STATUSES = [
  "open",
  "confirming",
  "paid",
  "settled",
  "expired",
  "canceled",
] as const;
/** Why money is held for the payer. */
export const HELD_REASONS = ["overpaid", "late", "expired", "canceled", "other_option"] as const;

/** 1Click's statuses of a NEAR Intents payment; SUCCESS, REFUNDED and FAILED are final. */
export const CROSS_CHAIN_STATUSES = [
  "PENDING_DEPOSIT",
  "KNOWN_DEPOSIT_TX",
  "INCOMPLETE_DEPOSIT",
  "PROCESSING",
  "SUCCESS",
  "REFUNDED",
  "FAILED",
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export type CrossChainStatus = (typeof CROSS_CHAIN_STATUSES)[number];
export type SettlementStatus = (typeof SETTLEMENT_STATUSES)[number];
export type RefundStatus = (typeof REFUND_STATUSES)[number];
export type ListStatus = (typeof LIST_STATUSES)[number];
export type HeldReason = (typeof HELD_REASONS)[number];

export const PAYMENT_PURPOSES = ["invoice", "checkout", "request"] as const;
export const PAYMENT_SOURCES = [...PAYMENT_PURPOSES, "payment_link"] as const;
export type PaymentSource = (typeof PAYMENT_SOURCES)[number];
export const DOCUMENT_KINDS = ["invoice", "request", "none"] as const;
export const CHECKOUT_STATES = ["open", "complete", "expired"] as const;
export type PaymentPurpose = (typeof PAYMENT_PURPOSES)[number];
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
export type CheckoutState = (typeof CHECKOUT_STATES)[number];

/** The merchant's payment state; paymentStatus keeps the raw value. */
export const PAYMENT_STATES = [
  "waiting",
  "confirming",
  "partially_paid",
  "paid",
  "overpaid",
  "expired",
  "canceled",
] as const;
export type PaymentState = (typeof PAYMENT_STATES)[number];
/** Where the received money is on its way to the profile's wallet. */
export const WALLET_STATES = ["none", "pending", "in_wallet", "delayed", "refused"] as const;
export type WalletState = (typeof WALLET_STATES)[number];

export const RECONCILIATION_STATUSES = ["verified", "pending", "review"] as const;
export type ReconciliationStatus = (typeof RECONCILIATION_STATUSES)[number];
/** The balances an invoice read carries. */
export interface InvoiceAmounts {
  reconciliationStatus: ReconciliationStatus;
  payable: string;
  held: string;
  observedRefunded: string;
  lastReturnTxHash: string | null;
  unreconciled: boolean;
  hasPolicyException: boolean;
}

export interface PaymentAmounts extends InvoiceAmounts {
  receiver: string;
  /** What settlement paid the recipient: the amount less the fees. */
  settled: string;
  fees: string;
  refunded: string;
}

export const FEES_PAID_BY = ["owner", "client"] as const;
/** owner: the fees are deducted at settlement. client: they are added on top of the price. */
export type FeesPaidBy = (typeof FEES_PAID_BY)[number];

/** An invoice option's fees, in its token's base units; the owner receives the amount less both. */
export interface InvoiceFees {
  /** Paid at settlement to the settler for its gas. */
  networkFee: string;
  /** Paid at settlement to Forwend. */
  platformFee: string;
  feesPaidBy: FeesPaidBy;
}

/** An option's fees, in its token's base units. */
export interface OptionFees extends InvoiceFees {
  /** The amount less both fees. */
  netAmount: string;
}

export interface PaymentReceipt {
  optionId: string;
  chainId: number;
  token: string;
  symbol: string;
  decimals: number;
  received: string;
  pending: string;
  /** Booked money on this option still owed to the payer. */
  held: string;
}

/** A transaction 1Click names; explorerUrl is "" when 1Click gave no https link. */
export interface CrossChainTx {
  hash: string;
  explorerUrl: string;
}

/** A NEAR Intents payment; amounts are base units of their token, null until 1Click reports them. */
export interface CrossChain {
  provider: "near_intents";
  quoteId: string;
  assetId: string;
  blockchain: string;
  symbol: string;
  coingeckoId: string | null;
  decimals: number;
  depositAddress: string;
  refundTo: string;
  amountIn: string;
  minAmountIn: string;
  amountOut: string;
  status: CrossChainStatus;
  deposited: string | null;
  delivered: string | null;
  refunded: string | null;
  refundReason: string | null;
  originTxs: CrossChainTx[];
  destinationTxs: CrossChainTx[];
  shownUntil: string;
  deadline: string;
  createdAt: string;
  depositSeenAt: string | null;
  convertedAt: string | null;
  /** 1Click's signed answer, as the pay page checks it. */
  signed: Record<string, unknown>;
}

/** What every payment answer carries: its label, mode, store, network and status. */
export interface PaymentSummary {
  paymentId: string;
  number: number | null;
  title: string | null;
  reference: string | null;
  livemode: boolean;
  storeName: string | null;
  chainId: number;
  symbol: string;
  optionLocked: boolean;
  optionCount: number;
  paymentStatus: PaymentStatus;
  state: PaymentState;
  confirming: boolean;
  closed: boolean;
}

/** The payment checkoutSessions.create returns. */
export interface CheckoutPayment extends PaymentSummary {
  closesAt: string;
  hostedUrl: string | null;
  /** The hosted page's token: what @forwend/js and @forwend/react take. */
  payToken: string | null;
  /** Money held for the payer; left out before any money is booked. */
  amounts?: { held: string };
}

/** A payment as payments.list returns it. */
export interface Payment extends PaymentSummary {
  source: PaymentSource;
  createdAt: string;
  decimals: number;
  amount: string;
  optionId: string;
  settlementStatus: SettlementStatus;
  wallet: WalletState;
  customerName: string | null;
  customerEmail: string | null;
  /** settled is what reached the wallet, net of fees; fees is what settlement paid. */
  amounts?: { payable: string; held: string; settled: string; fees: string; refunded: string };
  receipts: {
    optionId: string;
    chainId: number;
    symbol: string;
    decimals: number;
    received: string;
    pending: string;
  }[];
  /** True while a NEAR Intents deposit pays this payment. */
  crossChain: boolean;
}

/** A checkout-sessions list item's payment: the full record. */
export interface CheckoutSessionPayment extends OptionFees {
  receipts: PaymentReceipt[];
  customerName: string | null;
  customerEmail: string | null;
  amounts?: PaymentAmounts;
  paymentId: string;
  source: PaymentSource;
  optionId: string;
  optionLocked: boolean;
  optionCount: number;
  symbol: string;
  decimals: number;
  purpose: PaymentPurpose;
  documentKind: DocumentKind;
  number: number | null;
  storeId: string | null;
  storeName: string | null;
  linkId: string | null;
  livemode: boolean;
  title: string | null;
  reference: string | null;
  chainId: number;
  token: string;
  amount: string;
  paymentStatus: PaymentStatus;
  settlementStatus: SettlementStatus;
  refundStatus: RefundStatus;
  state: PaymentState;
  wallet: WalletState;
  dueDate: string | null;
  confirming: boolean;
  closed: boolean;
  createdAt: string;
  closesAt: string;
  hostedUrl: string | null;
  /** The hosted page's token: what @forwend/js and @forwend/react take. */
  payToken: string | null;
  /**
   * A NEAR Intents payment; a list fills it only while that deposit pays this payment.
   * With status SUCCESS it paid if optionLocked is false or optionId is the Base USDC option; else the USDC is held.
   */
  crossChain: CrossChain | null;
}

/** One payment as payments.get returns it. */
export interface PaymentDetails
  extends CheckoutPayment,
    Pick<
      Payment,
      "source" | "createdAt" | "decimals" | "amount" | "optionId" | "settlementStatus" | "wallet"
    > {
  documentKind: DocumentKind;
  storeId: string | null;
  linkId: string | null;
  /** held is booked money on the option still owed to the payer. */
  receipts: { optionId: string; received: string; pending: string; held: string }[];
  /**
   * A NEAR Intents payment.
   * With status SUCCESS it paid if optionLocked is false or optionId is the Base USDC option; else the USDC is held.
   */
  crossChain: PaymentCrossChain | null;
  customer: { name: string | null; email: string | null };
  metadata: Record<string, string>;
  /** Base units of the paymentId option's token; quantity has 2 decimals. */
  items: { description: string; quantity: string; unitPrice: string; amount: string }[];
  options: PaymentOption[];
  problems: PaymentProblem[];
}

/** What a payment's own read shows of a NEAR Intents payment. */
export interface PaymentCrossChain
  extends Pick<
    CrossChain,
    | "blockchain"
    | "symbol"
    | "coingeckoId"
    | "decimals"
    | "amountIn"
    | "status"
    | "deposited"
    | "refunded"
    | "originTxs"
    | "depositSeenAt"
    | "convertedAt"
  > {
  destinationTxs: { hash: string; explorerUrl?: string }[];
}

/** A token and network the payer may pay with. */
export interface PaymentOption extends Omit<OptionFees, "netAmount"> {
  optionId: string;
  chainId: number;
  token: string;
  symbol: string;
  decimals: number;
  amount: string;
  settlementStatus: SettlementStatus;
  amounts: { payable: string; settled: string; refunded: string } | null;
  settlement: PaymentSettlement | null;
  /** Held money sent back to the payer, in chain order. */
  returns: PaymentReturn[];
  deposits: Omit<Deposit, "from" | "blockNumber">[];
}

/** The move of an option's money to the profile wallet. */
export interface PaymentSettlement {
  status: string;
  wait: string | null;
  signedAt: string | null;
  txHash: string | null;
  /** The settlement seen to succeed, a mined replacement too; display only. */
  receiptTxHash: string | null;
  /** Null before a successful receipt. */
  blocksLeft: number | null;
  secondsLeft: number | null;
}

export interface PaymentReturn {
  txHash: string;
  /** The payer's address the money went to. */
  to: string;
  amount: string;
  blockTime: string;
}

export const DEPOSIT_STATUSES = ["detected", "confirmed"] as const;
export type DepositStatus = (typeof DEPOSIT_STATUSES)[number];

/** A transfer's amount and progress, in its token's base units, as an invoice read gives it. */
export interface InvoiceDeposit {
  amount: string;
  /** confirmed once its block is final. */
  status: DepositStatus;
  /** Sent after the close: held for the payer unless the owner reopens the invoice. */
  late: boolean;
  /** The part booked to the owner; null until the ledger books it. */
  paid: string | null;
  blocksLeft: number;
  blocksTotal: number;
  secondsLeft: number;
}

/** A transfer to an option's receive address, in its token's base units. */
export interface Deposit extends InvoiceDeposit {
  txHash: string;
  logIndex: number;
  from: string;
  blockNumber: number;
  blockTime: string;
}

/** Totals of every transfer, beyond the deposits a read lists. */
export interface DepositSummary {
  count: number;
  onTimeAmount: string;
  lateAmount: string;
  /** On time, and not booked yet. */
  pendingAmount: string;
}

export const PAYMENT_PROBLEM_CODES = [
  "verification_pending",
  "reconciliation_required",
  "partial_payment",
  "held_funds",
  "outflow_unreconciled",
  "funds_movement_exception",
  "settlement_delayed",
  "settlement_refused",
  "webhook_delivery",
] as const;
export const PAYMENT_PROBLEM_ACTIONS = [
  "wait",
  "share_checkout",
  "review_funds",
  "review_settlement",
  "review_webhooks",
  "ask_admin",
] as const;

/** Something about a payment that needs a look, and what to do. */
export interface PaymentProblem {
  code: (typeof PAYMENT_PROBLEM_CODES)[number];
  action: (typeof PAYMENT_PROBLEM_ACTIONS)[number];
  amount: string | null;
  asset: { symbol: string; decimals: number } | null;
  optionId: string | null;
  endpointId: string | null;
  eventId: string | null;
  reason: string | null;
}

/** A merchant profile's store. storeId is public and grants nothing. */
export interface Store {
  storeId: string;
  name: string;
  defaultExpiresIn: number;
  /** The origins that may frame this store's checkout. */
  allowedOrigins: string[];
  brandColor: string | null;
  logoAt: string | null;
  tokensOff: { chainId: number; token: string }[];
  updatedAt: string;
}

/** A checkout session as checkoutSessions.create returns it. */
export interface CheckoutSession {
  sessionId: string;
  payment: CheckoutPayment;
}

/** What checkoutSessions.get returns: what your server checks before it ships an order. */
export interface CheckoutSessionRead {
  payment: Pick<PaymentSummary, "paymentStatus" | "reference">;
}

/** A checkout session as checkoutSessions.list returns it. */
export interface CheckoutSessionItem {
  sessionId: string;
  status: CheckoutState;
  payment: CheckoutSessionPayment;
}

export interface CreateCheckoutSession {
  storeId: string;
  amountUsd: string;
  reference?: string;
  title?: string;
  expiresIn?: number;
  /** Who pays the fees; omitted, the profile's choice applies. client adds them to the price. */
  feesPaidBy?: FeesPaidBy;
  returnUrl?: string;
  metadata?: CreateInvoice["metadata"];
  customer?: Pick<NonNullable<CreateInvoice["client"]>, "name" | "email">;
  items?: CreateInvoice["lines"];
}

export interface ListPayments extends ListCheckoutSessions {
  q?: string;
  source?: PaymentSource;
  linkId?: string;
  status?: ListStatus;
  paymentStatus?: PaymentStatus;
  settlementStatus?: SettlementStatus;
  refundStatus?: RefundStatus;
  state?: PaymentState;
  wallet?: WalletState;
  /** Exactly your order's reference. */
  reference?: string;
}

export interface ListCheckoutSessions {
  limit?: number;
  cursor?: string;
  storeId?: string;
}

/** An invoice in its owner's list; its terms are the first-paid option's, else the first option's. */
export interface Invoice {
  invoiceId: string;
  payToken: string | null;
  optionCount: number;
  /** A payment before the close is not final yet: show partially_paid as confirming. */
  confirming: boolean;
  /** The checkout closed unpaid; paymentStatus turns expired once the chain is final. */
  closed: boolean;
  /** Null for a payment-link invoice before its first deposit. */
  number: number | null;
  title: string | null;
  note: string | null;
  dueDate: string | null;
  client: { name: string | null; email: string | null };
  store?: { name: string };
  metadata: Record<string, string>;
  chainId: number;
  token: string;
  amount: string;
  closesAt: string;
  paymentStatus: PaymentStatus;
  /** The list's state filter matches it. */
  state: PaymentState;
}

/** A token and network an invoice accepts, with its own id and amount. */
export interface InvoiceOption extends InvoiceFees {
  optionId: string;
  chainId: number;
  token: string;
  symbol: string;
  decimals: number;
  amount: string;
  amounts?: InvoiceAmounts;
  /** On an option other than the shown one, they are held for the payer. */
  deposits: InvoiceDeposit[];
}

/** An invoice option as a webhook carries it, with its receive address. */
export interface WebhookInvoiceOption extends InvoiceOption, OptionFees {
  /** The chain's name, such as base-sepolia. */
  network: string;
  receiveAddress: string;
  closesAt: string;
  amounts?: PaymentAmounts;
  depositSummary?: DepositSummary;
  deposits: Deposit[];
}

/** The other invoice of a Revise. */
export interface InvoiceRevision {
  invoiceId: string;
  number: number;
}

/** The other invoice of a Revise, as a webhook carries it; payToken is the replacement's pay link, null otherwise. */
export interface Revision extends InvoiceRevision {
  payToken: string | null;
}

/** An email to the client; sentAt and failedAt stay null while it waits. */
export interface InvoiceSend {
  requestedAt: string;
  sentAt: string | null;
  failedAt: string | null;
}

export const SETTLEMENT_WAITS = [
  "signing",
  "finalizing",
  "retrying",
  "dailyLimit",
  "refused",
] as const;
export const REMINDER_STEPS = ["before", "due", "after"] as const;
export const HISTORY_ACTORS = ["owner", "payer", "system"] as const;
/** The fields whose edits the payer sees. */
export const UPDATE_FIELDS = ["reference", "note", "dueDate"] as const;
export const EDITED_FIELDS = ["memo", "clientEmail", "returnUrl", ...UPDATE_FIELDS] as const;
export type SettlementWait = (typeof SETTLEMENT_WAITS)[number];
export type ReminderStep = (typeof REMINDER_STEPS)[number];
export type HistoryActor = (typeof HISTORY_ACTORS)[number];
export type UpdateField = (typeof UPDATE_FIELDS)[number];
export type EditedField = (typeof EDITED_FIELDS)[number];

/** A change to an invoice; the fields its kind does not use are null. */
export interface InvoiceHistory {
  id: number;
  /** Such as invoice.created, invoice.paid or crosschain.converted. */
  kind: string;
  actor: HistoryActor;
  at: string;
  step: ReminderStep | null;
  field: EditedField | null;
  from: string | null;
  to: string | null;
  until: string | null;
  related: { number: number } | null;
}

/** A change to an invoice as a webhook carries it. */
export interface WebhookInvoiceHistory extends InvoiceHistory {
  optionId: string | null;
  /** In asset's base units when asset is set, else in the option's token. */
  amount: string | null;
  /** The 1Click asset a cross-chain amount is in. */
  asset: string | null;
  txHash: string | null;
  related: Revision | null;
}

/** One invoice, as create, get, cancel, reopen and send return it. */
export interface InvoiceDetails extends Invoice, InvoiceFees {
  amounts?: InvoiceAmounts;
  linkId?: string;
  /** The option the terms are in; invoiceId for a fixed invoice. */
  optionId: string;
  /** Final payments here reached 1.00 USD: money sent to other options is held. */
  optionLocked: boolean;
  supplyDate: string | null;
  reference: string | null;
  /** A price agreed in fiat; amount is in the currency's minor units. */
  agreedValue: { currency: string; amount: string; decimals: number; date: string } | null;
  client: {
    name: string | null;
    email: string | null;
    address: string | null;
    country: string | null;
    taxId: string | null;
  };
  store?: { storeId: string; name: string };
  /** The profile's billing details when the invoice was made. */
  issuer: {
    name: string;
    address: string;
    country: string;
    taxId: string | null;
    email: string;
  } | null;
  senderName: string | null;
  returnUrl: string | null;
  livemode: boolean;
  expiresAt: string;
  settlementStatus: SettlementStatus;
  createdAt: string;
  paidAt: string | null;
  settledAt: string | null;
  canceledAt: string | null;
  depositSummary?: Pick<DepositSummary, "onTimeAmount" | "lateAmount">;
  /** At most 100 transfers, in chain order; depositSummary has the totals. */
  deposits: InvoiceDeposit[];
  options: InvoiceOption[];
  /** Base units of the invoiceId option's token. */
  lines: PaymentDetails["items"];
  /** When Check status may run again; null when it may now. */
  nextCheckAt: string | null;
  replacedBy: InvoiceRevision | null;
  replaces: InvoiceRevision | null;
  /** A NEAR Intents payment: what the payer sends on its chain, and 1Click's status. */
  crossChain: Pick<
    CrossChain,
    "blockchain" | "symbol" | "coingeckoId" | "decimals" | "amountIn" | "deposited" | "status"
  > | null;
  /** Why paid money has not reached the profile wallet yet; null when it is not waiting. */
  settlementWait: { kind: SettlementWait; until: string | null; secondsLeft: number | null } | null;
  sends: InvoiceSend[];
  reminders: {
    on: boolean;
    stoppedAt: string | null;
    emails: (InvoiceSend & { step: ReminderStep })[];
  };
  /** Null when the invoice doesn't repeat. */
  retainer: {
    endDate: string | null;
    nextDueDate: string | null;
    nextOn: string | null;
    stoppedAt: string | null;
  } | null;
  /** Newest first. */
  history: InvoiceHistory[];
  /** Pay page loads. */
  views: { count: number; firstAt: string | null; lastAt: string | null };
  memo: string | null;
  /** The close a reopen would give now; null when it can't reopen. */
  reopenUntil: string | null;
}

/** An invoice as a webhook carries it: the owner's read, the payment terms and the full records. */
export interface WebhookInvoice extends InvoiceDetails, OptionFees {
  amounts?: PaymentAmounts;
  purpose: PaymentPurpose;
  documentKind: DocumentKind;
  /** The option the payer last picked; only payments decide the option. */
  pickedOptionId: string | null;
  brand: { storeId: string; color: string | null; logoAt: string | null } | null;
  /** The profile wallet that settlement pays. */
  recipient: string;
  factory: string;
  receiveAddress: string;
  settleDeadline: string;
  refundStatus: RefundStatus;
  wallet: WalletState;
  settlementTxHash: string | null;
  depositSummary?: DepositSummary;
  deposits: Deposit[];
  options: WebhookInvoiceOption[];
  /** The edits the payer sees, newest first; from and to are a due date's. */
  updates: { at: string; field: UpdateField; from: string | null; to: string | null }[];
  replacedBy: Revision | null;
  replaces: Revision | null;
  /** A NEAR Intents payment. */
  crossChain: CrossChain | null;
  /** The payee takes payments from other chains. */
  crossChainOn: boolean;
  history: WebhookInvoiceHistory[];
}

/** What a create takes; the API checks each value. */
export interface CreateInvoice {
  chainId?: number;
  token?: string;
  /** Base units of the token, as a string. */
  amount?: string;
  /** Or a USD amount the payer pays in any accepted stablecoin. */
  amountUsd?: string;
  expiresIn?: number;
  /** Who pays the fees; omitted, the profile's choice applies. client adds them to the price. */
  feesPaidBy?: FeesPaidBy;
  title?: string;
  note?: string;
  dueDate?: string;
  supplyDate?: string;
  reference?: string;
  senderName?: string;
  returnUrl?: string;
  storeId?: string;
  metadata?: Record<string, string>;
  client?: { name?: string; email?: string; address?: string; country?: string; taxId?: string };
  /** Line items that add up exactly to amount or amountUsd. */
  lines?: { description: string; quantity: string; unitPrice: string }[];
  /** A price agreed in fiat: decimal major units, e.g. "10.50" for EUR 10.50. */
  agreedValue?: { currency: string; amount: string; date: string };
  reminders?: boolean;
  /** The profile's invoice this one replaces. */
  replaces?: string;
  /** Repeat every month until endDate, or until stopped. */
  repeat?: { endDate?: string };
}

export interface ListInvoices {
  /** Items per page, 1 to 100. */
  limit?: number;
  status?: ListStatus;
  state?: PaymentState;
  /** Search text, as the owner's invoice list takes it. */
  q?: string;
  /** Start after this cursor instead of the first page. */
  cursor?: string;
}

export interface ListWebhookEvents {
  /** Events per page, 1 to 100. */
  limit?: number;
  type?: WebhookEventType;
  cursor?: string;
}

/** Money held for the payer, on invoice.held. */
export interface Held {
  amount: string;
  reason: HeldReason;
  optionId: string | null;
}

/** An invoice change, as a webhook carries it and the events list returns it. */
export interface WebhookEvent {
  id: string;
  type: WebhookEventType;
  livemode: boolean;
  /** The invoice's events in order, from 1. */
  sequence: number;
  timestamp: string;
  data: { invoice: WebhookInvoice; held: Held | null };
}

/** The owner's check of an endpoint: it names no invoice. */
export interface TestWebhookEvent {
  id: string;
  type: "webhook.test";
  livemode: boolean;
  timestamp: string;
  data: Record<string, never>;
}

/** One way an AI agent can pay with x402: an amount of a token on a network, to the profile wallet. */
export interface X402Requirements {
  scheme: "exact";
  /** CAIP-2, such as eip155:8453 for Base. */
  network: string;
  /** The price in the token's base units. */
  amount: string;
  asset: string;
  payTo: string;
  maxTimeoutSeconds: number;
  /** The token's EIP-712 domain, which the agent's signature uses. */
  extra: { name: string; version: string };
}

/** What an agent pays for, as the merchant's server describes it. */
export interface X402Resource {
  url: string;
  description?: string;
  mimeType?: string;
}

/** The body of x402.pay: the agent's PAYMENT-SIGNATURE header, the route's price and what it serves. */
export interface PayX402 {
  paymentSignature: string;
  /** A USD amount from 0.001 to 100, such as "0.01". */
  price: string;
  resource: X402Resource;
}

/** An AI agent's x402 payment: verified, then settling, then settled or failed. */
export interface AgentPayment {
  paymentId: string;
  status: "verified" | "settling" | "settled" | "failed";
  network: string;
  chainId: number;
  token: string;
  symbol: string;
  decimals: number;
  /** Base units. */
  amount: string;
  /** The agent's wallet. */
  payer: string;
  payTo: string;
  resource: { url: string; description: string };
  txHash: string | null;
  /** The facilitator's error code when the settle failed. */
  failure: string | null;
  storeId: string | null;
  livemode: boolean;
  createdAt: string;
  settledAt: string | null;
}

/** x402.settle's answer: the payment and the PAYMENT-RESPONSE header for the agent. */
export interface SettledAgentPayment extends AgentPayment {
  paymentResponse: string;
}

export interface ListAgentPayments {
  limit?: number;
  cursor?: string;
}
