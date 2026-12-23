import { analyticsSchema } from "@/features/analytics/schemas/analytics";
import type {
  Analytics,
  AnalyticsRange,
  AnalyticsScope,
} from "@/features/analytics/types/analytics";
import { apiSlice, PROFILE_MODE_TAG, profilePath } from "@/shared/api/api-slice";

// The api places payments on this reader's own weekday and hour, in UTC without a zone. A browser that can't tell
// its zone names one the api would refuse ("Etc/Unknown", "+03:00").
function timeZone(): string | undefined {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone?.includes("/") && zone !== "Etc/Unknown" ? zone : undefined;
}

export const analyticsApi = apiSlice.injectEndpoints({
  endpoints: (build) => ({
    getAnalytics: build.query<Analytics, { scope: AnalyticsScope; range: AnalyticsRange }>({
      query: ({ scope, range }) =>
        scope.profileId === undefined
          ? {
              url: "/v1/analytics",
              params: { range, timeZone: timeZone(), livemode: scope.livemode },
            }
          : {
              url: profilePath(scope.profileId, "analytics"),
              params: {
                range,
                timeZone: timeZone(),
                ...(scope.storeId ? { storeId: scope.storeId } : {}),
              },
            },
      responseSchema: analyticsSchema,
      providesTags: (_result, _error, { scope }) =>
        scope.profileId === undefined ? [] : [{ type: PROFILE_MODE_TAG, id: scope.profileId }],
    }),
  }),
});

export const { useGetAnalyticsQuery } = analyticsApi;
