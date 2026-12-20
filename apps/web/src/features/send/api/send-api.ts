import { pendingSendsSchema, sendFeeSchema, sendSchema } from "@/features/send/schemas/send";
import type { PendingSend, Send, SendFee, SendRequest } from "@/features/send/types/send";
import { apiSlice, PROFILE_MODE_TAG, profilePath } from "@/shared/api/api-slice";

const sends = (profileId: string) => profilePath(profileId, "sends");

export const sendApi = apiSlice.injectEndpoints({
  endpoints: (build) => ({
    prepareSend: build.mutation<Send, SendRequest>({
      query: ({ profileId, ...body }) => ({ url: sends(profileId), method: "POST", body }),
      responseSchema: sendSchema,
    }),
    approveSend: build.mutation<Send, { profileId: string; sendId: string }>({
      query: ({ profileId, sendId }) => ({
        url: `${sends(profileId)}/${encodeURIComponent(sendId)}/approve`,
        method: "POST",
      }),
      responseSchema: sendSchema,
    }),
    submitSend: build.mutation<
      Send,
      { profileId: string; sendId: string } & ({ txHash: string } | { signature: string })
    >({
      query: ({ profileId, sendId, ...body }) => ({
        url: `${sends(profileId)}/${encodeURIComponent(sendId)}/submit`,
        method: "POST",
        body,
      }),
      responseSchema: sendSchema,
      invalidatesTags: (_result, _error, { profileId }) => [
        { type: "PendingSends", id: profileId },
      ],
    }),
    cancelSend: build.mutation<void, { profileId: string; sendId: string }>({
      query: ({ profileId, sendId }) => ({
        url: `${sends(profileId)}/${encodeURIComponent(sendId)}/cancel`,
        method: "POST",
      }),
    }),
    listPendingSends: build.query<{ sends: PendingSend[] }, string>({
      query: (profileId) => sends(profileId),
      responseSchema: pendingSendsSchema,
      providesTags: (_result, _error, profileId) => [
        { type: "PendingSends", id: profileId },
        { type: PROFILE_MODE_TAG, id: profileId },
      ],
    }),
    getSendFee: build.query<
      SendFee,
      { profileId: string; chainId: number; token: string; to: string }
    >({
      query: ({ profileId, chainId, token, to }) => ({
        url: `${sends(profileId)}/fee`,
        params: { chainId, token, to },
      }),
      responseSchema: sendFeeSchema,
      providesTags: (_result, _error, { profileId }) => [{ type: PROFILE_MODE_TAG, id: profileId }],
    }),
    getSend: build.query<Send, { profileId: string; sendId: string }>({
      query: ({ profileId, sendId }) => `${sends(profileId)}/${encodeURIComponent(sendId)}`,
      responseSchema: sendSchema,
      providesTags: (_result, _error, { profileId }) => [{ type: PROFILE_MODE_TAG, id: profileId }],
    }),
  }),
});

export const {
  usePrepareSendMutation,
  useApproveSendMutation,
  useSubmitSendMutation,
  useCancelSendMutation,
  useGetSendFeeQuery,
  useGetSendQuery,
  useListPendingSendsQuery,
} = sendApi;
