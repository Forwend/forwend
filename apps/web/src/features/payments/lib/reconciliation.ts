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

/** Where the money came from and went: start + received - fees - returned - sent = left, and left = moving + held. */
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
    left: BigInt(a.closing.receiver),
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

/** One amount over several tokens in USD cents, each stablecoin at $1. */
export function totalCents(assets: readonly ReconciliationAsset[], part: keyof MoneyFlow): bigint {
  const scale = Math.max(2, ...assets.map((a) => a.decimals));
  const sum = assets.reduce(
    (total, a) => total + moneyFlow(a)[part] * 10n ** BigInt(scale - a.decimals),
    0n,
  );
  return sum / 10n ** BigInt(scale - 2);
}
