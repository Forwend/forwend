import {
  ALL_PROFILES,
  ANALYTICS_PARAMS,
  ANALYTICS_RANGES,
  DEFAULT_ANALYTICS_RANGE,
} from "@/features/analytics/constants/analytics";
import { ANALYTICS_COPY as COPY } from "@/features/analytics/constants/analytics-copy";
import type { AnalyticsRange } from "@/features/analytics/types/analytics";
import { usdFigure } from "@/features/balances/lib/balances";
import { APP_ROUTES } from "@/shared/config/routes";
import { MONEY_COPY } from "@/shared/constants/money-copy";
import { usdCents } from "@/shared/lib/money";

const COUNT = new Intl.NumberFormat("en-US");
const PERCENT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const DAY = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const MONTH = new Intl.DateTimeFormat(undefined, { month: "short", timeZone: "UTC" });
const MONTH_YEAR = new Intl.DateTimeFormat(undefined, {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export function countText(n: number): string {
  return COUNT.format(n);
}

/** "62.4%"; a share of something, however small, is never "0%". */
export function shareText(basisPoints: number, some: boolean): string {
  return some && basisPoints < 10 ? "<0.1%" : `${PERCENT.format(basisPoints / 100)}%`;
}

/** The size of a change, without its sign: "12.4". */
export function changeSize(basisPoints: number): string {
  return PERCENT.format(Math.abs(basisPoints) / 100);
}

/** "1,250.50 USD", "<0.01 USD" for payments worth less than a cent, "—" when a token has no price. */
export function volumeText(usd: string | null, some: boolean): string {
  return usd === null ? "—" : `${usdFigure(usdCents(usd), some)} ${MONEY_COPY.usd}`;
}

const dateOf = (start: string) => new Date(`${start}T00:00:00Z`);

/** Under the plot: "Dec 22", or "Dec" for a month. */
export function axisLabel(start: string, range: AnalyticsRange): string {
  return (range === ANALYTICS_RANGES.year ? MONTH : DAY).format(dateOf(start));
}

/** In the readout: "Dec 22", "Week of Dec 16" or "December 2026". */
export function pointLabel(start: string, range: AnalyticsRange): string {
  if (range === ANALYTICS_RANGES.year) return MONTH_YEAR.format(dateOf(start));
  const day = DAY.format(dateOf(start));
  return range === ANALYTICS_RANGES.quarter ? COPY.weekOf(day) : day;
}

/** The page for all profiles, one store, or the whole open profile, at a range. */
export function analyticsHref(
  range: AnalyticsRange,
  place: { all?: boolean; storeId?: string } = {},
): string {
  const params = new URLSearchParams();
  if (place.all) params.set(ANALYTICS_PARAMS.scope, ALL_PROFILES);
  if (place.storeId) params.set(ANALYTICS_PARAMS.storeId, place.storeId);
  if (range !== DEFAULT_ANALYTICS_RANGE) params.set(ANALYTICS_PARAMS.range, range);
  const query = params.toString();
  return `${APP_ROUTES.analytics}${query && `?${query}`}`;
}
