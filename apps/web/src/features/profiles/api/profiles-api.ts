import { z } from "zod";
import {
  billingDetailsBodySchema,
  createProfileBodySchema,
  meSchema,
  notificationsSchema,
  profileFeesSchema,
  profileModeSchema,
  profileSchema,
  profileTokensSchema,
  recordPlaceSchema,
} from "@/features/profiles/schemas/profiles";
import type { BillingDetailsBody } from "@/features/profiles/types/billing-details";
import type { Notifications } from "@/features/profiles/types/notifications";
import type {
  FeesPaidBy,
  Me,
  NewProfileKind,
  Profile,
  RecordKind,
  RecordPlace,
} from "@/features/profiles/types/profile";
import type { ProfileTokens, TokenRef, TokenSwitch } from "@/features/profiles/types/tokens";
import { HTTP_STATUS } from "@/shared/api/api-error";
import {
  AGENT_NETWORKS_TAG,
  apiSlice,
  LINKS_TAG,
  PROFILE_MODE_TAG,
  profilePath,
} from "@/shared/api/api-slice";

export const profilesApi = apiSlice.injectEndpoints({
  endpoints: (build) => ({
    /** Signs the user up on the first call. */
    signUp: build.query<Me, void>({
      query: () => ({ url: "/v1/me", method: "POST" }),
      responseSchema: meSchema,
    }),
    /** Which of the user's profiles holds a record, in either mode; 404 when none does. */
    findRecord: build.query<RecordPlace, { kind: RecordKind; recordId: string }>({
      query: ({ kind, recordId }) => `/v1/records/${kind}/${encodeURIComponent(recordId)}`,
      responseSchema: recordPlaceSchema,
      providesTags: (place) => (place ? [{ type: PROFILE_MODE_TAG, id: place.profileId }] : []),
    }),
    createProfile: build.mutation<
      Profile,
      { idempotencyKey: string; body: { kind: NewProfileKind; name: string } }
    >({
      query: ({ idempotencyKey, body }) => ({
        url: "/v1/profiles",
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body,
      }),
      argSchema: z.object({ idempotencyKey: z.string().min(1), body: createProfileBodySchema }),
      responseSchema: profileSchema,
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            profilesApi.util.updateQueryData("signUp", undefined, (me) => {
              if (!me.profiles.some((p) => p.profileId === data.profileId)) me.profiles.push(data);
            }),
          );
        } catch {
          // Shown by the form.
        }
      },
    }),
    /** null until saved (404 billing_details_not_found). */
    getBillingDetails: build.query<BillingDetailsBody | null, string>({
      query: (profileId) => ({
        url: profilePath(profileId, "billing-details"),
        validateStatus: (response) => response.ok || response.status === HTTP_STATUS.notFound,
      }),
      transformResponse: (data: BillingDetailsBody, meta) =>
        meta?.response?.status === HTTP_STATUS.notFound ? null : data,
      responseSchema: billingDetailsBodySchema.nullable(),
    }),
    saveBillingDetails: build.mutation<
      BillingDetailsBody,
      { profileId: string; body: BillingDetailsBody }
    >({
      query: ({ profileId, body }) => ({
        url: profilePath(profileId, "billing-details"),
        method: "PUT",
        body,
      }),
      argSchema: z.object({ profileId: z.guid(), body: billingDetailsBodySchema }),
      responseSchema: billingDetailsBodySchema,
      invalidatesTags: (_result, error, { profileId }) =>
        error ? [] : [{ type: LINKS_TAG, id: profileId }],
      async onQueryStarted({ profileId }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(profilesApi.util.upsertQueryData("getBillingDetails", profileId, data));
        } catch {
          // Shown by the form.
        }
      },
    }),
    getNotifications: build.query<Notifications, string>({
      query: (profileId) => profilePath(profileId, "notifications"),
      responseSchema: notificationsSchema,
    }),
    saveNotifications: build.mutation<Notifications, { profileId: string; email: boolean }>({
      query: ({ profileId, email }) => ({
        url: profilePath(profileId, "notifications"),
        method: "PUT",
        body: { email },
      }),
      responseSchema: notificationsSchema,
      async onQueryStarted({ profileId }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(profilesApi.util.upsertQueryData("getNotifications", profileId, data));
        } catch {
          // Shown by the page.
        }
      },
    }),
    /** Invalidates this profile's mode-dependent reads; mounted ones refetch and idle ones clear. */
    saveProfileMode: build.mutation<
      { livemode: boolean },
      { profileId: string; livemode: boolean }
    >({
      query: ({ profileId, livemode }) => ({
        url: profilePath(profileId, "mode"),
        method: "PUT",
        body: { livemode },
      }),
      responseSchema: profileModeSchema,
      invalidatesTags: (_result, error, { profileId }) =>
        error ? [] : [{ type: PROFILE_MODE_TAG, id: profileId }],
      async onQueryStarted({ profileId }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            profilesApi.util.updateQueryData("signUp", undefined, (me) => {
              const profile = me.profiles.find((p) => p.profileId === profileId);
              if (profile) profile.livemode = data.livemode;
            }),
          );
        } catch {
          // Shown by the page.
        }
      },
    }),
    saveProfileFees: build.mutation<
      { feesPaidBy: FeesPaidBy },
      { profileId: string; feesPaidBy: FeesPaidBy }
    >({
      query: ({ profileId, feesPaidBy }) => ({
        url: profilePath(profileId, "fees"),
        method: "PUT",
        body: { feesPaidBy },
      }),
      responseSchema: profileFeesSchema,
      async onQueryStarted({ profileId }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            profilesApi.util.updateQueryData("signUp", undefined, (me) => {
              const profile = me.profiles.find((p) => p.profileId === profileId);
              if (profile) profile.feesPaidBy = data.feesPaidBy;
            }),
          );
        } catch {
          // Shown by the page.
        }
      },
    }),
    // Read through useGetProfileTokensQuery and useGetCrossChainSwitchQuery, so one request serves both.
    getProfileTokens: build.query<ProfileTokens, string>({
      query: (profileId) => profilePath(profileId, "tokens"),
      responseSchema: profileTokensSchema,
      providesTags: (_result, _error, profileId) => [{ type: PROFILE_MODE_TAG, id: profileId }],
    }),
    // Each save writes only its own part, so a save still in flight never undoes the other's guess.
    saveCrossChainSwitch: build.mutation<boolean, { profileId: string; on: boolean }>({
      query: ({ profileId, on }) => ({
        url: profilePath(profileId, "tokens"),
        method: "PUT",
        body: { crossChain: on },
      }),
      argSchema: z.object({ profileId: z.guid(), on: z.boolean() }),
      transformResponse: (data: { crossChain: boolean }) => data.crossChain,
      responseSchema: z.boolean(),
      async onQueryStarted({ profileId, on }, { dispatch, queryFulfilled }) {
        const setOn = (crossChain: boolean) =>
          profilesApi.util.updateQueryData("getProfileTokens", profileId, (saved) => {
            saved.crossChain = crossChain;
          });
        const guess = dispatch(setOn(on));
        try {
          const { data } = await queryFulfilled;
          dispatch(setOn(data));
        } catch {
          // Shown by the page.
          guess.undo();
        }
      },
    }),
    saveProfileTokens: build.mutation<TokenSwitch[], { profileId: string; off: TokenRef[] }>({
      query: ({ profileId, off }) => ({
        url: profilePath(profileId, "tokens"),
        method: "PUT",
        body: { off },
      }),
      transformResponse: (data: { tokens: TokenSwitch[] }) => data.tokens,
      responseSchema: profileTokensSchema.shape.tokens,
      invalidatesTags: (_result, error, { profileId }) =>
        error
          ? []
          : [
              { type: LINKS_TAG, id: profileId },
              { type: AGENT_NETWORKS_TAG, id: profileId },
            ],
      async onQueryStarted({ profileId, off }, { dispatch, queryFulfilled }) {
        const guess = dispatch(
          profilesApi.util.updateQueryData("getProfileTokens", profileId, ({ tokens }) => {
            for (const t of tokens)
              t.on = !off.some((o) => o.chainId === t.chainId && o.token === t.token);
          }),
        );
        try {
          const { data } = await queryFulfilled;
          dispatch(
            profilesApi.util.updateQueryData("getProfileTokens", profileId, (saved) => {
              saved.tokens = data;
            }),
          );
        } catch {
          // Shown by the page.
          guess.undo();
        }
      },
    }),
  }),
});

export const {
  useSignUpQuery,
  useFindRecordQuery,
  useCreateProfileMutation,
  useGetBillingDetailsQuery,
  useSaveBillingDetailsMutation,
  useGetNotificationsQuery,
  useSaveNotificationsMutation,
  useSaveProfileTokensMutation,
  useSaveCrossChainSwitchMutation,
  useSaveProfileModeMutation,
  useSaveProfileFeesMutation,
} = profilesApi;

export function useGetProfileTokensQuery(profileId: string, options?: { skip?: boolean }) {
  return profilesApi.endpoints.getProfileTokens.useQuery(profileId, {
    ...options,
    selectFromResult: (result) => ({
      ...result,
      data: result.data?.tokens,
      currentData: result.currentData?.tokens,
    }),
  });
}

export function useGetCrossChainSwitchQuery(profileId: string) {
  return profilesApi.endpoints.getProfileTokens.useQuery(profileId, {
    selectFromResult: ({ currentData }) => ({ currentData: currentData?.crossChain }),
  });
}
