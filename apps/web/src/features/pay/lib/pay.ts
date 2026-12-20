import { RECONCILIATION_STATES } from "@/features/invoices/constants/invoices";
import { depositAmount } from "@/features/invoices/lib/invoices";
import type { PublicInvoice } from "@/features/invoices/types/invoices";
import { PAY_STATES, PAY_TOKENS } from "@/features/pay/constants/pay";
import { PAY_COPY } from "@/features/pay/constants/pay-copy";
import type { PayState, PayStatus, PayToken } from "@/features/pay/types/pay";
import { CROSS_CHAIN_STATUSES } from "@/shared/constants/chains";
import {
  API_DEPOSIT_STATUSES,
  API_PAYMENT_STATUSES,
  API_SETTLEMENT_STATUSES,
} from "@/shared/constants/payment-state";
import { tokenKey } from "@/shared/lib/chains";
import { amountText } from "@/shared/lib/money";

export function withOption(inv: PublicInvoice, optionId: string | undefined): PublicInvoice {
  const o = inv.optionLocked
    ? undefined
    : (firstPaymentOption(inv) ?? inv.options.find((x) => x.optionId === optionId?.toLowerCase()));
  return o
    ? {
        ...inv,
        deposits: o.deposits,
        depositSummary: o.depositSummary,
        amounts: o.amounts,
        closesAt: o.closesAt ?? inv.closesAt,
        optionId: o.optionId,
        chainId: o.chainId,
        token: o.token,
        amount: o.amount,
        networkFee: o.networkFee,
        platformFee: o.platformFee,
        feesPaidBy: o.feesPaidBy,
        receiveAddress: o.receiveAddress,
      }
    : inv;
}

export function payToken(inv: PublicInvoice): PayToken | null {
  return PAY_TOKENS[tokenKey(inv)] ?? null;
}

export function payeeName(inv: PublicInvoice): string | undefined {
  return inv.issuer?.name ?? inv.senderName ?? undefined;
}

export function stateLine(inv: PublicInvoice, pay: PayStatus, token: PayToken): string {
  return PAY_COPY.states[pay.state]({
    delayed: pay.delayed,
    received: amountText(pay.received, token),
    remaining: amountText(pay.remaining, token),
    total: amountText(BigInt(inv.amount), token),
    payee: payeeName(inv) ?? PAY_COPY.creator,
  });
}

/** Public amounts use the token registry bundled with the page, never API-supplied decimal metadata. */
export function payerNoticeOptions(options: PublicInvoice["options"]): PublicInvoice["options"] {
  return options.flatMap((option) => {
    const token = PAY_TOKENS[tokenKey(option)];
    return token ? [{ ...option, symbol: token.symbol, decimals: token.decimals }] : [];
  });
}

/** Held money on options the payer did not choose; none until one is chosen. */
export function heldOnOtherOptions(
  inv: PublicInvoice,
): { optionId: string; chainId: number; units: bigint; token: PayToken }[] {
  if (!inv.optionLocked) return [];
  return payerNoticeOptions(inv.options)
    .filter(
      (o) =>
        o.optionId !== inv.optionId &&
        (o.amounts ? BigInt(o.amounts.held) > 0n : o.deposits.length > 0),
    )
    .map((o) => ({
      optionId: o.optionId,
      chainId: o.chainId,
      units: o.amounts ? BigInt(o.amounts.held) : depositAmount(o, false) + depositAmount(o, true),
      token: { symbol: o.symbol, decimals: o.decimals },
    }));
}

/** On-time money over the amount, capped at held money once booked; late money takes held money first. */
export function overpaid(inv: PublicInvoice): bigint {
  const extra = depositAmount(inv, false) - BigInt(inv.amount);
  if (extra <= 0n) return 0n;
  if (!inv.amounts || inv.amounts.unreconciled) return extra;
  const held = BigInt(inv.amounts.held);
  let late = depositAmount(inv, true);
  if (late > held) late = held;
  const rest = held - late;
  if (extra > rest) return rest;
  return extra;
}

export function seenInFull(inv: PublicInvoice): boolean {
  return depositAmount(inv, false) >= BigInt(inv.amount);
}

// A last-moment transfer lands after the close and is held; the browser clock may run behind.
const CLOSE_EARLY_MS = 5 * 60_000;
const DELAYED_MS = 5 * 60_000;

export function checkoutClosesAt(inv: Pick<PublicInvoice, "closesAt">): number {
  return Date.parse(inv.closesAt) - CLOSE_EARLY_MS;
}

/** Paid and settled come only from the API, never from the deposits. */
export function payState(inv: PublicInvoice, now: number): PayStatus {
  const amount = BigInt(inv.amount);
  const sum = (late: boolean) => depositAmount(inv, late);
  const canceled = inv.paymentStatus === API_PAYMENT_STATUSES.canceled;
  const closed =
    canceled ||
    inv.closed ||
    now >= checkoutClosesAt(inv) ||
    inv.paymentStatus === API_PAYMENT_STATUSES.expired ||
    inv.paymentStatus === API_PAYMENT_STATUSES.expiredPartiallyPaid;
  const pending = inv.depositSummary
    ? BigInt(inv.depositSummary.pendingAmount)
    : inv.deposits
        .filter((d) => !d.late && d.paid === null)
        .reduce((n, d) => n + BigInt(d.amount), 0n);
  const received = inv.amounts
    ? closed
      ? BigInt(inv.amounts.payable) + BigInt(inv.amounts.held)
      : BigInt(inv.amounts.payable) + pending
    : sum(false);
  const rawLate = sum(true);
  const netHeld = inv.amounts ? BigInt(inv.amounts.held) : rawLate;
  let late = rawLate;
  if (netHeld < late) late = netHeld;
  if (inv.amounts?.unreconciled) late = 0n;
  const confirming = inv.deposits.some(
    (d) => !d.late && d.status !== API_DEPOSIT_STATUSES.confirmed,
  );
  const closing = closed && inv.amounts !== undefined && BigInt(inv.amounts.payable) > 0n;
  // Booked closed with nothing payable: the money is held, and no confirmation will make it paid.
  const allHeld = closed && inv.amounts !== undefined && !closing;
  const awaitingChoice =
    inv.optionCount > 1 && !inv.optionLocked && Boolean(firstPaymentOption(inv));
  const review = Boolean(
    inv.amounts?.hasPolicyException ||
      (inv.amounts?.unreconciled &&
        inv.amounts.reconciliationStatus !== RECONCILIATION_STATES.pending),
  );
  const checking =
    inv.amounts?.reconciliationStatus === RECONCILIATION_STATES.pending && inv.deposits.length > 0;
  const state: PayState =
    inv.paymentStatus === API_PAYMENT_STATUSES.paid &&
    inv.settlementStatus === API_SETTLEMENT_STATUSES.settled
      ? PAY_STATES.settled
      : inv.paymentStatus === API_PAYMENT_STATUSES.paid
        ? PAY_STATES.paid
        : review
          ? PAY_STATES.review
          : canceled
            ? PAY_STATES.canceled
            : checking
              ? PAY_STATES.checking
              : // Still confirming counts its blocks, even while it decides the option.
                confirming
                ? PAY_STATES.confirming
                : awaitingChoice
                  ? PAY_STATES.checking
                  : closing
                    ? PAY_STATES.closing
                    : received >= amount && !allHeld
                      ? PAY_STATES.checking
                      : received > 0n
                        ? closed
                          ? PAY_STATES.closedPartial
                          : PAY_STATES.partial
                        : closed
                          ? PAY_STATES.closed
                          : PAY_STATES.waiting;
  return {
    state,
    delayed:
      state === PAY_STATES.checking &&
      inv.deposits.some(
        (deposit) =>
          deposit.status === API_DEPOSIT_STATUSES.confirmed &&
          deposit.paid === null &&
          now - Date.parse(deposit.blockTime) > DELAYED_MS,
      ),
    closed,
    canSend:
      !closed &&
      !awaitingChoice &&
      !review &&
      !checking &&
      received < amount &&
      state !== PAY_STATES.paid &&
      state !== PAY_STATES.settled,
    received,
    remaining: received < amount ? amount - received : 0n,
    late,
  };
}

export function clockRuns(inv: PublicInvoice): boolean {
  const { state, closed } = payState(inv, 0);
  return (
    state === PAY_STATES.checking ||
    (!closed && state !== PAY_STATES.paid && state !== PAY_STATES.settled)
  );
}

/** Next upcoming timestamp where a time-driven checkout state can change, or 0 once none remain. */
export function payClockUntil(
  answer: PublicInvoice,
  invoice: PublicInvoice,
  now = Date.now(),
): number {
  if (!clockRuns(invoice)) return 0;
  let next = Number.POSITIVE_INFINITY;
  const consider = (ts: number) => {
    if (ts > now && ts < next) next = ts;
  };
  consider(checkoutClosesAt(invoice));
  for (const option of answer.options) {
    consider(checkoutClosesAt({ closesAt: option.closesAt ?? answer.closesAt }));
  }
  for (const deposit of invoice.deposits) {
    if (deposit.status === API_DEPOSIT_STATUSES.confirmed && deposit.paid === null) {
      consider(Date.parse(deposit.blockTime) + DELAYED_MS + 1);
    }
  }
  if (invoice.crossChain?.status === CROSS_CHAIN_STATUSES.incomplete) {
    consider(Date.parse(invoice.crossChain.deadline));
  }
  return Number.isFinite(next) ? next : 0;
}

const FINAL_STATUSES: readonly string[] = [
  API_PAYMENT_STATUSES.canceled,
  API_PAYMENT_STATUSES.expired,
  API_PAYMENT_STATUSES.expiredPartiallyPaid,
];
// 1Click takes deposits past the close, and a delivery can still reach Base after SUCCESS.
const CROSS_CHAIN_MOVING: readonly string[] = [
  CROSS_CHAIN_STATUSES.pending,
  CROSS_CHAIN_STATUSES.success,
  CROSS_CHAIN_STATUSES.knownDeposit,
  CROSS_CHAIN_STATUSES.incomplete,
  CROSS_CHAIN_STATUSES.processing,
];

// Matches backend trackAfter (1 hour): keep polling after SUCCESS while an overpayment refund has not landed yet.
const CROSS_CHAIN_REFUND_WAIT_MS = 60 * 60_000;

function crossChainRefundPending(inv: PublicInvoice): boolean {
  const c = inv.crossChain;
  if (!c || c.status !== CROSS_CHAIN_STATUSES.success || !c.convertedAt) return false;
  if (BigInt(c.refunded ?? "0") > 0n) return false;
  return (
    BigInt(c.deposited ?? "0") > BigInt(c.amountIn) &&
    Date.now() - Date.parse(c.convertedAt) < CROSS_CHAIN_REFUND_WAIT_MS
  );
}

export function payFinal(inv: PublicInvoice): boolean {
  if (crossChainRefundPending(inv)) return false;
  if (inv.settlementStatus === API_SETTLEMENT_STATUSES.settled) return true;
  return (
    FINAL_STATUSES.includes(inv.paymentStatus) &&
    !inv.confirming &&
    !inv.deposits.some((d) => d.status !== API_DEPOSIT_STATUSES.confirmed) &&
    !CROSS_CHAIN_MOVING.includes(inv.crossChain?.status ?? "")
  );
}

export function receiptDeposits(inv: PublicInvoice) {
  return inv.deposits.filter((d) => d.paid !== null && BigInt(d.paid) > 0n);
}

const UNITS = [
  ["day", 86_400],
  ["hour", 3_600],
  ["min", 60],
  ["s", 1],
] as const;
const PLURAL: ReadonlySet<string> = new Set(["day", "hour"]);

const SHOW_SECONDS_UNDER_S = 120;

export function shortDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  let left = total;
  const parts: string[] = [];
  for (const [unit, size] of UNITS) {
    if (parts.length === 2) break;
    if (unit === "s" && total >= SHOW_SECONDS_UNDER_S) break;
    const n = Math.floor(left / size);
    left -= n * size;
    if (n > 0 || parts.length > 0)
      parts.push(`${n} ${unit}${n !== 1 && PLURAL.has(unit) ? "s" : ""}`);
  }
  return parts.join(" ") || "0 s";
}

/** As the ledger's leastAmount: the first option whose on-time money reaches min(a tenth, 1.00 USD). */
export function firstPaymentOption(
  inv: PublicInvoice,
): PublicInvoice["options"][number] | undefined {
  type Crossing = {
    option: PublicInvoice["options"][number];
    deposit: PublicInvoice["deposits"][number];
  };
  const earlier = (a: Crossing, b: Crossing) =>
    Date.parse(a.deposit.blockTime) - Date.parse(b.deposit.blockTime) ||
    a.option.chainId - b.option.chainId ||
    a.deposit.blockNumber - b.deposit.blockNumber ||
    a.deposit.logIndex - b.deposit.logIndex;
  let first: Crossing | undefined;
  for (const option of inv.options) {
    const whole = 10n ** BigInt(option.decimals);
    const tenth = BigInt(option.amount) / 10n > 0n ? BigInt(option.amount) / 10n : 1n;
    const least = tenth < whole ? tenth : whole;
    let total = 0n;
    for (const deposit of option.deposits
      .filter((d) => !d.late)
      .sort((a, b) => earlier({ option, deposit: a }, { option, deposit: b }))) {
      total += BigInt(deposit.amount);
      if (total >= least) {
        if (!first || earlier({ option, deposit }, first) < 0) first = { option, deposit };
        break;
      }
    }
  }
  return first?.option;
}
