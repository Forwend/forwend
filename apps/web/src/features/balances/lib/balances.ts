import { BALANCE_FIELDS } from "@/features/balances/constants/balances";
import { BALANCES_COPY } from "@/features/balances/constants/balances-copy";
import type { BalanceField, Balances, TokenBalance } from "@/features/balances/types/balances";
import { totalUsdCents } from "@/features/prices/lib/prices";
import type { TokenPrice } from "@/features/prices/types/prices";
import { MONEY_COPY } from "@/shared/constants/money-copy";
import { formatUsd, shortUsd } from "@/shared/lib/money";

/** USD of an amount: one above zero but worth under a cent, cut to 0 cents, reads "<0.01", never "0.00". */
export function usdFigure(cents: bigint, some: boolean, format = shortUsd): string {
  return some && cents === 0n ? BALANCES_COPY.lessThanCent : format(cents);
}

export function heldUsdText(units: bigint, cents: bigint): string {
  return `${usdFigure(cents, units > 0n, formatUsd)} ${MONEY_COPY.usd}`;
}

/** Whether any token has money in the field. */
export function holds(balances: Balances, field: BalanceField): boolean {
  return balances.tokens.some((t) => BigInt(fieldUnits(t, field) ?? "0") > 0n);
}

// An older API read has no settling part: its pending is the nearest.
const settling = (t: TokenBalance) => t.settling ?? t.pending;

function notFinal(t: TokenBalance): string {
  return (BigInt(t.pending) - BigInt(settling(t))).toString();
}

export function fieldUnits(t: TokenBalance, field: BalanceField): string | null {
  if (field === BALANCE_FIELDS.notFinal) return notFinal(t);
  if (field === BALANCE_FIELDS.settling) return settling(t);
  if (field === BALANCE_FIELDS.confirming || field === BALANCE_FIELDS.partial)
    return t[field] ?? "0";
  return t[field];
}

// null while a balance is unread or a token has no price: never valued at 1 USD.
export function marketUsd(
  balances: Balances,
  field: BalanceField,
  prices: readonly TokenPrice[] | undefined,
): bigint | null {
  if (!prices || balances.tokens.length === 0) return null;
  const amounts = [];
  for (const t of balances.tokens) {
    const amount = fieldUnits(t, field);
    if (amount === null) return null;
    amounts.push({
      chainId: t.chainId,
      token: t.token,
      baseUnits: BigInt(amount),
      decimals: t.decimals,
    });
  }
  return totalUsdCents(prices, amounts);
}

/** With a balance on screen the error stays until a read succeeds, so its notice doesn't blink at each retry. */
export function balancesFailed(read: {
  currentData?: Balances;
  error?: unknown;
  isError: boolean;
}): boolean {
  return read.currentData ? read.error !== undefined : read.isError;
}
