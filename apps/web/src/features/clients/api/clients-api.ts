import { z } from "zod";
import { CLIENT_PICKER_SIZE, CLIENTS_PAGE_SIZE } from "@/features/clients/constants/clients";
import {
  clientDetailSchema,
  clientsPageSchema,
  savedClientBodySchema,
} from "@/features/clients/schemas/clients";
import type {
  Client,
  ClientDetail,
  ClientsPage,
  SavedClientBody,
} from "@/features/clients/types/clients";
import { apiSlice, PROFILE_MODE_TAG, profilePath } from "@/shared/api/api-slice";

const CLIENTS_TAG = "Clients";

const clientsUrl = (profileId: string) => profilePath(profileId, "clients");
const clientUrl = (profileId: string, clientId: string) =>
  `${clientsUrl(profileId)}/${encodeURIComponent(clientId)}`;

export const clientsApi = apiSlice
  .enhanceEndpoints({ addTagTypes: [CLIENTS_TAG] })
  .injectEndpoints({
    endpoints: (build) => ({
      /** By name; q searches the name, the email and the tax ID. */
      listClients: build.infiniteQuery<
        ClientsPage,
        { profileId: string; q?: string },
        string | null
      >({
        infiniteQueryOptions: {
          initialPageParam: null,
          getNextPageParam: (last) => last.nextCursor,
        },
        query: ({ queryArg: { profileId, q }, pageParam }) => ({
          url: clientsUrl(profileId),
          params: {
            limit: CLIENTS_PAGE_SIZE,
            ...(q ? { q } : {}),
            ...(pageParam ? { cursor: pageParam } : {}),
          },
        }),
        responseSchema: clientsPageSchema,
        providesTags: (_result, _error, { profileId }) => [
          { type: CLIENTS_TAG, id: profileId },
          { type: PROFILE_MODE_TAG, id: profileId },
        ],
      }),
      searchClients: build.query<Client[], { profileId: string; q?: string }>({
        query: ({ profileId, q }) => ({
          url: clientsUrl(profileId),
          params: { limit: CLIENT_PICKER_SIZE, ...(q ? { q } : {}) },
        }),
        rawResponseSchema: clientsPageSchema,
        transformResponse: (data: ClientsPage) => data.items,
        providesTags: (_result, _error, { profileId }) => [
          { type: CLIENTS_TAG, id: profileId },
          { type: PROFILE_MODE_TAG, id: profileId },
        ],
      }),
      /** 404 for another profile's client or one that was deleted. */
      getClient: build.query<ClientDetail, { profileId: string; clientId: string }>({
        query: ({ profileId, clientId }) => clientUrl(profileId, clientId),
        responseSchema: clientDetailSchema,
        providesTags: (_result, _error, { profileId, clientId }) => [
          { type: CLIENTS_TAG, id: clientId },
          { type: PROFILE_MODE_TAG, id: profileId },
        ],
      }),
      /** PUT to an id the browser picks, so a retried save makes one client. */
      saveClient: build.mutation<
        void,
        { profileId: string; clientId: string; body: SavedClientBody }
      >({
        query: ({ profileId, clientId, body }) => ({
          url: clientUrl(profileId, clientId),
          method: "PUT",
          body,
        }),
        argSchema: z.object({
          profileId: z.guid(),
          clientId: z.guid(),
          body: savedClientBodySchema,
        }),
        invalidatesTags: (_result, _error, { profileId, clientId }) => [
          { type: CLIENTS_TAG, id: profileId },
          { type: CLIENTS_TAG, id: clientId },
        ],
      }),
      deleteClient: build.mutation<void, { profileId: string; clientId: string }>({
        query: ({ profileId, clientId }) => ({
          url: clientUrl(profileId, clientId),
          method: "DELETE",
        }),
        invalidatesTags: (_result, _error, { profileId, clientId }) => [
          { type: CLIENTS_TAG, id: profileId },
          { type: CLIENTS_TAG, id: clientId },
        ],
      }),
    }),
  });

export const {
  useListClientsInfiniteQuery,
  useSearchClientsQuery,
  useGetClientQuery,
  useSaveClientMutation,
  useDeleteClientMutation,
} = clientsApi;
