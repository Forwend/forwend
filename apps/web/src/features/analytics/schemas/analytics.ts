import { z } from "zod";
import { ANALYTICS_RANGES, type ANALYTICS_SOURCES } from "@/features/analytics/constants/analytics";
import { apiDate, count, evmAddress, openEnum, usdAmount } from "@/shared/schemas/api";

const usd = usdAmount.nullable(); // null when a token has no market price
const change = z.number().int().nullable(); // basis points; null with nothing to compare with

const partSchema = z.object({
  payments: count,
  volumeUsd: usd,
  shareBasisPoints: count.nullable(),
  changeBasisPoints: change,
});

export const analyticsSchema = z.object({
  range: z.enum(ANALYTICS_RANGES),
  figures: z.object({
    volumeUsd: usd,
    payments: count,
    averageUsd: usd,
    started: count,
    startedPaid: count,
    paidBasisPoints: count.nullable(),
  }),
  change: z.object({ volume: change, payments: change, average: change, paid: change }),
  series: z.array(z.object({ start: apiDate, payments: count, volumeUsd: usd, beforeUsd: usd })),
  profiles: z.array(partSchema.extend({ profileId: z.guid() })),
  stores: z.array(partSchema.extend({ storeId: z.guid().nullable(), name: z.string().nullable() })),
  sources: z.array(
    partSchema.extend({
      source: openEnum<(typeof ANALYTICS_SOURCES)[keyof typeof ANALYTICS_SOURCES]>(),
    }),
  ),
  tokens: z.array(partSchema.extend({ chainId: count, token: evmAddress, symbol: z.string() })),
  links: z.array(partSchema.extend({ linkId: z.guid(), title: z.string() })),
  busy: z.array(z.object({ weekday: count, hour: count, payments: count })),
});
