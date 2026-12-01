import { formatTokenAmount } from "@forwend/ui-web";
import { AMOUNT_ERRORS, USD_DECIMALS } from "@/shared/constants/money";
import { MONEY_COPY } from "@/shared/constants/money-copy";
import type { AmountError } from "@/shared/types/money";

/** Fraction digits that show the amount exactly: at least 2, more only when the amount has them. */
export function exactDigits(baseUnits: bigint, decimals: number): number {
  const fraction = (baseUnits % 10n ** BigInt(decimals)).toString().padStart(decimals, "0");
  return Math.min(decimals, Math.max(2, fraction.replace(/0+$/, "").length));
}

/** Every digit the amount has, at least two: "1,250.50", "0.000001". */
export function exactAmount(baseUnits: bigint, decimals: number): string {
  return formatTokenAmount({
    baseUnits,
    decimals,
    fractionDigits: exactDigits(baseUnits, decimals),
  });
}

// Past a million an amount is read at a glance; under 1 it shows at most this many decimals.
const COMPACT_STEPS = [
  [9, "B"],
  [6, "M"],
] as const;
const SMALL_DIGITS = 4;

/** Fraction digits for a glance: 2 from 1 up, at most 4 below; never rounds up, so the exact amount goes in a title. */
export function shortDigits(baseUnits: bigint, decimals: number): number {
  return baseUnits >= 10n ** BigInt(decimals)
    ? Math.min(decimals, 2)
    : Math.min(SMALL_DIGITS, exactDigits(baseUnits, decimals));
}

/** An amount for a glance: "2.12B", "8.28M", "1,250.50", "0.0012", "<0.0001". */
export function shortAmount(baseUnits: bigint, decimals: number): string {
  const sign = baseUnits < 0n ? "-" : "";
  const units = baseUnits < 0n ? -baseUnits : baseUnits;
  const one = 10n ** BigInt(decimals);
  for (const [power, suffix] of COMPACT_STEPS) {
    if (units >= one * 10n ** BigInt(power)) {
      const figures = formatTokenAmount({ baseUnits: units, decimals: decimals + power });
      return `${sign}${figures.replace(/\.?0+$/, "")}${suffix}`;
    }
  }
  if (units > 0n && decimals > SMALL_DIGITS && units < 10n ** BigInt(decimals - SMALL_DIGITS)) {
    return `${sign}<0.${"0".repeat(SMALL_DIGITS - 1)}1`;
  }
  return (
    sign +
    formatTokenAmount({ baseUnits: units, decimals, fractionDigits: shortDigits(units, decimals) })
  );
}

export function amountText(units: bigint, of: { decimals: number; symbol: string }): string {
  return `${exactAmount(units, of.decimals)} ${of.symbol}`;
}

export function formatUsd(cents: bigint): string {
  return formatTokenAmount({ baseUnits: cents, decimals: USD_DECIMALS });
}

/** USD for a glance: "2.12M" past a million, else as formatUsd. */
export function shortUsd(cents: bigint): string {
  return shortAmount(cents, USD_DECIMALS);
}

export function usdText(cents: bigint): string {
  return `${formatUsd(cents)} ${MONEY_COPY.usd}`;
}

/** USD cents of a decimal like "25" or "25.50", whose form the caller has checked. */
export function usdCents(amount: string): bigint {
  const [whole = "0", fraction = ""] = amount.split(".");
  return BigInt(whole) * 100n + BigInt(`${fraction}00`.slice(0, 2));
}

/** "25.50" for 2550 cents. */
export function usdFromCents(cents: bigint): string {
  return `${cents / 100n}.${(cents % 100n).toString().padStart(2, "0")}`;
}

/** Exact, never through a float. A comma is refused: "12,50" could mean 12.50 or 1250. */
export function parseTokenAmount(text: string, decimals: number): bigint | AmountError {
  const match = /^(\d*)\.?(\d*)$/.exec(text.trim());
  if (!match || (!match[1] && !match[2])) return AMOUNT_ERRORS.format;
  const [, whole = "", fraction = ""] = match;
  if (fraction.length > decimals) return AMOUNT_ERRORS.decimals;
  const units = BigInt(whole + fraction.padEnd(decimals, "0"));
  return units === 0n ? AMOUNT_ERRORS.zero : units;
}
