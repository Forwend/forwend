import { z } from "zod";
import { storeBodySchema, storeSchema, storesSchema } from "@/features/stores/schemas/stores";
import type { Store, StoreBody } from "@/features/stores/types/stores";
import {
  AGENT_NETWORKS_TAG,
  apiSlice,
  LINKS_TAG,
  PROFILE_MODE_TAG,
  profilePath,
} from "@/shared/api/api-slice";

const STORES_TAG = "Stores";

const storesUrl = (profileId: string) => profilePath(profileId, "stores");

export const storesApi = apiSlice.enhanceEndpoints({ addTagTypes: [STORES_TAG] }).injectEndpoints({
  endpoints: (build) => ({
    listStores: build.query<Store[], string>({
      query: (profileId) => storesUrl(profileId),
      rawResponseSchema: storesSchema,
      transformResponse: (data: { stores: Store[] }) => data.stores,
      providesTags: (_result, _error, profileId) => [
        { type: STORES_TAG, id: profileId },
        { type: PROFILE_MODE_TAG, id: profileId },
      ],
    }),
    getStore: build.query<Store, { profileId: string; storeId: string }>({
      query: ({ profileId, storeId }) => `${storesUrl(profileId)}/${encodeURIComponent(storeId)}`,
      responseSchema: storeSchema,
      providesTags: (_result, _error, { profileId, storeId }) => [
        { type: STORES_TAG, id: storeId },
        { type: PROFILE_MODE_TAG, id: profileId },
      ],
    }),
    /** PUT to an id the browser picks, so a retried save makes one store. */
    saveStore: build.mutation<void, { profileId: string; storeId: string; body: StoreBody }>({
      query: ({ profileId, storeId, body }) => ({
        url: `${storesUrl(profileId)}/${encodeURIComponent(storeId)}`,
        method: "PUT",
        body,
      }),
      argSchema: z.object({ profileId: z.guid(), storeId: z.guid(), body: storeBodySchema }),
      invalidatesTags: (_result, _error, { profileId, storeId }) => [
        { type: STORES_TAG, id: profileId },
        { type: STORES_TAG, id: storeId },
        { type: LINKS_TAG, id: profileId },
        { type: AGENT_NETWORKS_TAG, id: profileId },
      ],
    }),
    saveStoreLogo: build.mutation<void, { profileId: string; storeId: string; logo: File }>({
      query: ({ profileId, storeId, logo }) => ({
        url: `${storesUrl(profileId)}/${encodeURIComponent(storeId)}/logo`,
        method: "PUT",
        body: logo,
        headers: { "Content-Type": logo.type },
      }),
      invalidatesTags: (_result, _error, { profileId, storeId }) => [
        { type: STORES_TAG, id: profileId },
        { type: STORES_TAG, id: storeId },
      ],
    }),
    deleteStoreLogo: build.mutation<void, { profileId: string; storeId: string }>({
      query: ({ profileId, storeId }) => ({
        url: `${storesUrl(profileId)}/${encodeURIComponent(storeId)}/logo`,
        method: "DELETE",
      }),
      invalidatesTags: (_result, _error, { profileId, storeId }) => [
        { type: STORES_TAG, id: profileId },
        { type: STORES_TAG, id: storeId },
      ],
    }),
  }),
});

export const {
  useListStoresQuery,
  useLazyListStoresQuery,
  useGetStoreQuery,
  useSaveStoreMutation,
  useSaveStoreLogoMutation,
  useDeleteStoreLogoMutation,
} = storesApi;
