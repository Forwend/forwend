import type { z } from "zod";
import type { ANALYTICS_RANGES, ANALYTICS_SOURCES } from "@/features/analytics/constants/analytics";
import type { analyticsSchema } from "@/features/analytics/schemas/analytics";

export type AnalyticsRange = (typeof ANALYTICS_RANGES)[keyof typeof ANALYTICS_RANGES];

export type AnalyticsSource = (typeof ANALYTICS_SOURCES)[keyof typeof ANALYTICS_SOURCES];

export type Analytics = z.infer<typeof analyticsSchema>;

export type AnalyticsPoint = Analytics["series"][number];

/** What every breakdown row has. */
export type AnalyticsPart = Pick<
  Analytics["sources"][number],
  "payments" | "volumeUsd" | "shareBasisPoints" | "changeBasisPoints"
>;

/** Two hours of a weekday, in the reader's time zone. */
export type AnalyticsSlot = Analytics["busy"][number];

/** One profile, or one of its stores; without a profile, all of the person's in one mode. */
export type AnalyticsScope =
  | { profileId: string; storeId?: string }
  | { profileId?: undefined; livemode: boolean };
