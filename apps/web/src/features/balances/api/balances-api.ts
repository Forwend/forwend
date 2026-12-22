import { BALANCES_KEEP_S } from "@/features/balances/constants/balances";
import { balanceHistorySchema, balancesSchema } from "@/features/balances/schemas/balances";
import type { BalanceHistory } from "@/features/balances/types/balance-history";
import type { Balances } from "@/features/balances/types/balances";
import { apiSlice, PROFILE_MODE_TAG, profilePath } from "@/shared/api/api-slice";

export const balancesApi = apiSlice.injectEndpoints({
  endpoints: (build) => ({
    getBalances: build.query<Balances, string>({
      query: (profileId) => profilePath(profileId, "balances"),
      responseSchema: balancesSchema,
      keepUnusedDataFor: BALANCES_KEEP_S,
      providesTags: (_result, _error, profileId) => [{ type: PROFILE_MODE_TAG, id: profileId }],
    }),
    getBalanceHistory: build.query<BalanceHistory, { profileId: string; days: number }>({
      query: ({ profileId, days }) => ({
        url: profilePath(profileId, "balance-history"),
        params: { days },
      }),
      responseSchema: balanceHistorySchema,
      keepUnusedDataFor: BALANCES_KEEP_S,
      providesTags: (_result, _error, { profileId }) => [{ type: PROFILE_MODE_TAG, id: profileId }],
    }),
  }),
});

export const { useGetBalancesQuery, useGetBalanceHistoryQuery } = balancesApi;
