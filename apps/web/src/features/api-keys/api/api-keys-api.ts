import { z } from "zod";
import {
  apiKeyBodySchema,
  apiKeysSchema,
  newApiKeySchema,
} from "@/features/api-keys/schemas/api-keys";
import type { ApiKey, ApiKeyBody, NewApiKey } from "@/features/api-keys/types/api-keys";
import { apiSlice, PROFILE_MODE_TAG, profilePath } from "@/shared/api/api-slice";

const KEYS_TAG = "ApiKeys";

const keysUrl = (profileId: string) => profilePath(profileId, "keys");

export const apiKeysApi = apiSlice.enhanceEndpoints({ addTagTypes: [KEYS_TAG] }).injectEndpoints({
  endpoints: (build) => ({
    listKeys: build.query<ApiKey[], string>({
      query: (profileId) => keysUrl(profileId),
      rawResponseSchema: apiKeysSchema,
      transformResponse: (data: { keys: ApiKey[] }) => data.keys,
      providesTags: (_result, _error, profileId) => [
        { type: KEYS_TAG, id: profileId },
        { type: PROFILE_MODE_TAG, id: profileId },
      ],
    }),
    createKey: build.mutation<NewApiKey, { profileId: string; body: ApiKeyBody }>({
      query: ({ profileId, body }) => ({ url: keysUrl(profileId), method: "POST", body }),
      argSchema: z.object({ profileId: z.guid(), body: apiKeyBodySchema }),
      responseSchema: newApiKeySchema,
      invalidatesTags: (_result, _error, { profileId }) => [{ type: KEYS_TAG, id: profileId }],
    }),
    rollKey: build.mutation<NewApiKey, { profileId: string; keyId: string; overlapHours: number }>({
      query: ({ profileId, keyId, overlapHours }) => ({
        url: `${keysUrl(profileId)}/${encodeURIComponent(keyId)}/roll`,
        method: "POST",
        body: { overlapHours },
      }),
      argSchema: z.object({
        profileId: z.guid(),
        keyId: z.guid(),
        overlapHours: z.number().int().min(0).max(168),
      }),
      responseSchema: newApiKeySchema,
      invalidatesTags: (_result, _error, { profileId }) => [{ type: KEYS_TAG, id: profileId }],
    }),
    revokeKey: build.mutation<void, { profileId: string; keyId: string }>({
      query: ({ profileId, keyId }) => ({
        url: `${keysUrl(profileId)}/${encodeURIComponent(keyId)}`,
        method: "DELETE",
      }),
      invalidatesTags: (_result, _error, { profileId }) => [{ type: KEYS_TAG, id: profileId }],
    }),
  }),
});

export const { useListKeysQuery, useCreateKeyMutation, useRollKeyMutation, useRevokeKeyMutation } =
  apiKeysApi;
