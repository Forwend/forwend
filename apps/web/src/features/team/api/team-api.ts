import { z } from "zod";
import { profilesApi } from "@/features/profiles/api/profiles-api";
import {
  acceptedSchema,
  grantBodySchema,
  invitationSchema,
  inviteBodySchema,
  invitedSchema,
  memberChangedSchema,
  teamSchema,
  toRollSchema,
} from "@/features/team/schemas/team";
import type {
  GrantBody,
  Invitation,
  InviteBody,
  Invited,
  MemberChanged,
  Team,
  ToRoll,
} from "@/features/team/types/team";
import { apiSlice, profilePath } from "@/shared/api/api-slice";

const TEAM_TAG = "Team";

// An Admin may change or remove themselves, so the profiles and permissions read again.
async function readMeAgain(
  dispatch: (action: unknown) => unknown,
  queryFulfilled: Promise<unknown>,
): Promise<void> {
  try {
    await queryFulfilled;
    await dispatch(
      profilesApi.endpoints.signUp.initiate(undefined, { forceRefetch: true, subscribe: false }),
    );
  } catch {
    // Shown by the dialog.
  }
}

export const teamApi = apiSlice.enhanceEndpoints({ addTagTypes: [TEAM_TAG] }).injectEndpoints({
  endpoints: (build) => ({
    getTeam: build.query<Team, string>({
      query: (profileId) => profilePath(profileId, "members"),
      responseSchema: teamSchema,
      providesTags: [TEAM_TAG],
    }),
    invite: build.mutation<Invited, { profileId: string; body: InviteBody }>({
      query: ({ profileId, body }) => ({
        url: profilePath(profileId, "invites"),
        method: "POST",
        body,
      }),
      argSchema: z.object({ profileId: z.guid(), body: inviteBodySchema }),
      responseSchema: invitedSchema,
      invalidatesTags: [TEAM_TAG],
    }),
    revokeInvite: build.mutation<void, { profileId: string; inviteId: string }>({
      query: ({ profileId, inviteId }) => ({
        url: profilePath(profileId, `invites/${encodeURIComponent(inviteId)}`),
        method: "DELETE",
      }),
      invalidatesTags: [TEAM_TAG],
    }),
    setMember: build.mutation<
      MemberChanged,
      { profileId: string; memberId: string; body: GrantBody }
    >({
      query: ({ profileId, memberId, body }) => ({
        url: profilePath(profileId, `members/${encodeURIComponent(memberId)}`),
        method: "PUT",
        body,
      }),
      argSchema: z.object({ profileId: z.guid(), memberId: z.guid(), body: grantBodySchema }),
      responseSchema: memberChangedSchema,
      invalidatesTags: [TEAM_TAG],
      onQueryStarted: (_, { dispatch, queryFulfilled }) => readMeAgain(dispatch, queryFulfilled),
    }),
    removeMember: build.mutation<ToRoll, { profileId: string; memberId: string }>({
      query: ({ profileId, memberId }) => ({
        url: profilePath(profileId, `members/${encodeURIComponent(memberId)}`),
        method: "DELETE",
      }),
      rawResponseSchema: z.object({ toRoll: toRollSchema }),
      transformResponse: (data: { toRoll: ToRoll }) => data.toRoll,
      invalidatesTags: [TEAM_TAG],
      onQueryStarted: (_, { dispatch, queryFulfilled }) => readMeAgain(dispatch, queryFulfilled),
    }),
    leaveTeam: build.mutation<void, string>({
      query: (profileId) => ({ url: profilePath(profileId, "leave"), method: "POST" }),
      async onQueryStarted(profileId, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
          dispatch(
            profilesApi.util.updateQueryData("signUp", undefined, (me) => {
              me.profiles = me.profiles.filter((p) => p.profileId !== profileId);
            }),
          );
        } catch {
          // Shown by the dialog.
        }
      },
    }),
    getInvitation: build.query<Invitation, string>({
      query: (token) => `/v1/invites/${encodeURIComponent(token)}`,
      responseSchema: invitationSchema,
    }),
    acceptInvite: build.mutation<{ profileId: string }, string>({
      query: (token) => ({
        url: `/v1/invites/${encodeURIComponent(token)}/accept`,
        method: "POST",
      }),
      responseSchema: acceptedSchema,
    }),
  }),
});

export const {
  useGetTeamQuery,
  useInviteMutation,
  useRevokeInviteMutation,
  useSetMemberMutation,
  useRemoveMemberMutation,
  useLeaveTeamMutation,
  useGetInvitationQuery,
  useAcceptInviteMutation,
} = teamApi;
