import type { ReconciliationAsset } from "@/features/payments/types/payments";

export const ASSET_STATES = {
  review: "review",
  delayed: "delayed",
  checking: "checking",
  confirming: "confirming",
  clear: "clear",
} as const;
export type AssetState = (typeof ASSET_STATES)[keyof typeof ASSET_STATES];

/** Money or a transfer the books don't explain yet, also when the row says something more serious. */
export const isChecking = (a: ReconciliationAsset) =>
  a.unreconciledReceivers > 0 || a.unbookedDeposits > 0 || a.unbookedOutflows > 0;

/** The one thing to say about a row, the most serious first. */
export function assetState(a: ReconciliationAsset): AssetState {
  if (a.policyExceptions > 0) return ASSET_STATES.review;
  if (!a.scanCurrent) return ASSET_STATES.delayed;
  if (isChecking(a)) return ASSET_STATES.checking;
  return a.pendingDeposits > 0 ? ASSET_STATES.confirming : ASSET_STATES.clear;
}

/** The report's sum, in reading order. */
export const SUM_PARTS = [
  "start",
  "received",
  "fees",
  "returned",
  "moving",
  "held",
  "sent",
] as const satisfies readonly (keyof MoneyFlow)[];

/** Where the money came from and went: start + received - fees - returned - moving - held = sent. */
export function moneyFlow(a: ReconciliationAsset) {
  const sent = BigInt(a.settled);
  const fees = BigInt(a.fees ?? "0");
  const returned = BigInt(a.refunded);
  return {
    start: BigInt(a.opening.receiver),
    received: BigInt(a.changes.receiver) + sent + fees + returned,
    fees,
    returned,
    sent,
    moving: BigInt(a.closing.payable),
    held: BigInt(a.closing.held),
  };
}
export type MoneyFlow = ReturnType<typeof moneyFlow>;

export const isQuiet = (a: ReconciliationAsset) =>
  a.policyExceptions === 0 &&
  a.pendingDeposits === 0 &&
  !isChecking(a) &&
  Object.values(moneyFlow(a)).every((units) => units === 0n);

const IN = ["start", "received"] as const;
const OUT = ["fees", "returned", "moving", "held", "sent"] as const;

/**
 * The sum over several tokens in USD cents, each stablecoin at $1. Amounts are cut to cents; the
 * figures that lost most get a cent back until the shown sum adds up.
 */
export function usdFlow(assets: readonly ReconciliationAsset[]): MoneyFlow {
  const scale = Math.max(2, ...assets.map((a) => a.decimals));
  const cent = 10n ** BigInt(scale - 2);
  const flows = assets.map((a) => ({
    flow: moneyFlow(a),
    unit: 10n ** BigInt(scale - a.decimals),
  }));
  const exact = (part: keyof MoneyFlow) =>
    flows.reduce((total, { flow, unit }) => total + flow[part] * unit, 0n);
  const cents = Object.fromEntries(
    SUM_PARTS.map((part) => [part, exact(part) / cent]),
  ) as MoneyFlow;
  const total = (parts: readonly (keyof MoneyFlow)[]) =>
    parts.reduce((sum, part) => sum + cents[part], 0n);
  const off = Number(total(IN) - total(OUT));
  const byLost = [...(off > 0 ? OUT : IN)].sort((a, b) =>
    Number((exact(b) % cent) - (exact(a) % cent)),
  );
  for (const part of byLost.slice(0, Math.abs(off))) cents[part] += 1n;
  return cents;
}
