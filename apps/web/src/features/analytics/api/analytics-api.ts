import { analyticsSchema } from "@/features/analytics/schemas/analytics";
import type {
  Analytics,
  AnalyticsRange,
  AnalyticsScope,
} from "@/features/analytics/types/analytics";
import { apiSlice, PROFILE_MODE_TAG, profilePath } from "@/shared/api/api-slice";

export const analyticsApi = apiSlice.injectEndpoints({
  endpoints: (build) => ({
    getAnalytics: build.query<Analytics, { scope: AnalyticsScope; range: AnalyticsRange }>({
      query: ({ scope, range }) =>
        scope.profileId === undefined
          ? { url: "/v1/analytics", params: { range, livemode: scope.livemode } }
          : {
              url: profilePath(scope.profileId, "analytics"),
              params: { range, ...(scope.storeId ? { storeId: scope.storeId } : {}) },
            },
      responseSchema: analyticsSchema,
      providesTags: (_result, _error, { scope }) =>
        scope.profileId === undefined ? [] : [{ type: PROFILE_MODE_TAG, id: scope.profileId }],
    }),
  }),
});

export const { useGetAnalyticsQuery } = analyticsApi;
