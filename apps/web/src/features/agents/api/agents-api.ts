import { AGENT_PAYMENTS_PAGE_SIZE, NETWORKS_PRICE } from "@/features/agents/constants/agents";
import {
  agentPaymentsPageSchema,
  agentSummarySchema,
  x402RequiredSchema,
} from "@/features/agents/schemas/agents";
import type {
  AgentPaymentsPage,
  AgentSummary,
  X402Requirements,
} from "@/features/agents/types/agents";
import { apiSlice, profilePath } from "@/shared/api/api-slice";

export const agentsApi = apiSlice.injectEndpoints({
  endpoints: (build) => ({
    /** The ways an agent can pay this profile now: one per network. */
    getAgentNetworks: build.query<X402Requirements[], string>({
      query: (profileId) => ({
        url: profilePath(profileId, "x402/requirements"),
        params: { price: NETWORKS_PRICE },
      }),
      rawResponseSchema: x402RequiredSchema,
      transformResponse: (data: { accepts: X402Requirements[] }) => data.accepts,
    }),
    /** Settled agent payments of today, 7 and 30 UTC days, and the routes paid most. */
    getAgentSummary: build.query<AgentSummary, string>({
      query: (profileId) => profilePath(profileId, "x402/summary"),
      responseSchema: agentSummarySchema,
    }),
    /** Settling and settled agent payments, newest first. */
    listAgentPayments: build.infiniteQuery<AgentPaymentsPage, string, string | null>({
      infiniteQueryOptions: {
        initialPageParam: null,
        getNextPageParam: (last) => last.nextCursor,
      },
      query: ({ queryArg: profileId, pageParam }) => ({
        url: profilePath(profileId, "x402/payments"),
        params: { limit: AGENT_PAYMENTS_PAGE_SIZE, ...(pageParam ? { cursor: pageParam } : {}) },
      }),
      responseSchema: agentPaymentsPageSchema,
    }),
  }),
});

export const {
  useGetAgentNetworksQuery,
  useGetAgentSummaryQuery,
  useListAgentPaymentsInfiniteQuery,
} = agentsApi;
