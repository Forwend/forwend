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

const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "short", timeZone: "UTC" });
const WEEKDAY_LONG = new Intl.DateTimeFormat(undefined, { weekday: "long", timeZone: "UTC" });
const HOUR = new Intl.DateTimeFormat(undefined, { hour: "numeric", timeZone: "UTC" });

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

// January 1, 2024 is a Monday.
const slotDate = (weekday: number, hour: number) => new Date(Date.UTC(2024, 0, weekday, hour));

/** "Mon" */
export function weekdayLabel(weekday: number): string {
  return WEEKDAY.format(slotDate(weekday, 0));
}

/** "6 PM", or "18" where the reader's clock has 24 hours. */
export function hourLabel(hour: number): string {
  return HOUR.format(slotDate(1, hour));
}

/** "Tuesday, 2 PM – 4 PM" */
export function slotLabel(weekday: number, hour: number): string {
  const day = WEEKDAY_LONG.format(slotDate(weekday, hour));
  return `${day}, ${hourLabel(hour)} – ${hourLabel(hour + 2)}`;
}

/** "Mon, 2 PM" */
export function shortSlot(weekday: number, hour: number): string {
  return `${weekdayLabel(weekday)}, ${hourLabel(hour)}`;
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
