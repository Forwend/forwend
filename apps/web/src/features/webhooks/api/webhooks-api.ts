import { z } from "zod";
import {
  deliveriesSchema,
  endpointBodySchema,
  endpointsSchema,
  resentSchema,
  secretsSchema,
} from "@/features/webhooks/schemas/webhooks";
import type {
  Delivery,
  EndpointBody,
  WebhookEndpoint,
  WebhookSecret,
} from "@/features/webhooks/types/webhooks";
import { apiSlice, PAYMENTS_TAG, PROFILE_MODE_TAG, profilePath } from "@/shared/api/api-slice";

const ENDPOINTS_TAG = "WebhookEndpoints";
const DELIVERIES_TAG = "WebhookDeliveries";

const hooksUrl = (profileId: string) => profilePath(profileId, "webhooks");
const hookUrl = (profileId: string, endpointId: string) =>
  `${hooksUrl(profileId)}/${encodeURIComponent(endpointId)}`;

type EndpointArg = { profileId: string; endpointId: string };
const endpointArg = z.object({ profileId: z.guid(), endpointId: z.guid() });

export const webhooksApi = apiSlice
  .enhanceEndpoints({ addTagTypes: [ENDPOINTS_TAG, DELIVERIES_TAG] })
  .injectEndpoints({
    endpoints: (build) => ({
      listEndpoints: build.query<WebhookEndpoint[], string>({
        query: (profileId) => hooksUrl(profileId),
        rawResponseSchema: endpointsSchema,
        transformResponse: (data: { endpoints: WebhookEndpoint[] }) => data.endpoints,
        providesTags: (_result, _error, profileId) => [
          { type: ENDPOINTS_TAG, id: profileId },
          { type: PROFILE_MODE_TAG, id: profileId },
        ],
      }),
      saveEndpoint: build.mutation<void, EndpointArg & { body: EndpointBody }>({
        query: ({ profileId, endpointId, body }) => ({
          url: hookUrl(profileId, endpointId),
          method: "PUT",
          body,
        }),
        argSchema: endpointArg.extend({ body: endpointBodySchema }),
        // Turning an endpoint on sends what waited for it.
        invalidatesTags: (_result, _error, { profileId, endpointId }) => [
          { type: ENDPOINTS_TAG, id: profileId },
          { type: DELIVERIES_TAG, id: endpointId },
          { type: PAYMENTS_TAG, id: profileId },
        ],
      }),
      deleteEndpoint: build.mutation<void, EndpointArg>({
        query: ({ profileId, endpointId }) => ({
          url: hookUrl(profileId, endpointId),
          method: "DELETE",
        }),
        argSchema: endpointArg,
        invalidatesTags: (_result, _error, { profileId, endpointId }) => [
          { type: ENDPOINTS_TAG, id: profileId },
          { type: DELIVERIES_TAG, id: endpointId },
          { type: PAYMENTS_TAG, id: profileId },
        ],
      }),
      // A mutation, not a query, so the secrets leave the store once shown.
      revealSecrets: build.mutation<WebhookSecret[], EndpointArg>({
        query: ({ profileId, endpointId }) => `${hookUrl(profileId, endpointId)}/secret`,
        argSchema: endpointArg,
        rawResponseSchema: secretsSchema,
        transformResponse: (data: { secrets: WebhookSecret[] }) => data.secrets,
      }),
      rotateSecret: build.mutation<WebhookSecret[], EndpointArg>({
        query: ({ profileId, endpointId }) => ({
          url: `${hookUrl(profileId, endpointId)}/secret/rotate`,
          method: "POST",
        }),
        argSchema: endpointArg,
        rawResponseSchema: secretsSchema,
        transformResponse: (data: { secrets: WebhookSecret[] }) => data.secrets,
      }),
      listDeliveries: build.query<Delivery[], EndpointArg>({
        query: ({ profileId, endpointId }) => `${hookUrl(profileId, endpointId)}/deliveries`,
        rawResponseSchema: deliveriesSchema,
        transformResponse: (data: { deliveries: Delivery[] }) => data.deliveries,
        providesTags: (_result, _error, { profileId, endpointId }) => [
          { type: DELIVERIES_TAG, id: endpointId },
          { type: PROFILE_MODE_TAG, id: profileId },
        ],
        // The list's last delivery follows each read, so a test the sheet sees delivered shows so in its row too.
        async onQueryStarted({ profileId, endpointId }, { dispatch, queryFulfilled }) {
          try {
            const { data } = await queryFulfilled;
            dispatch(
              webhooksApi.util.updateQueryData("listEndpoints", profileId, (list) => {
                const row = list.find((e) => e.endpointId === endpointId);
                const newest = data[0];
                if (row)
                  row.lastDelivery = newest
                    ? { status: newest.status, createdAt: newest.createdAt }
                    : null;
              }),
            );
          } catch {
            // Shown by the sheet.
          }
        },
      }),
      resendDelivery: build.mutation<void, EndpointArg & { eventId: string }>({
        query: ({ profileId, endpointId, eventId }) => ({
          url: `${hookUrl(profileId, endpointId)}/deliveries/${encodeURIComponent(eventId)}/resend`,
          method: "POST",
        }),
        invalidatesTags: (_result, _error, { profileId, endpointId }) => [
          { type: DELIVERIES_TAG, id: endpointId },
          { type: PAYMENTS_TAG, id: profileId },
        ],
      }),
      resendFailed: build.mutation<number, EndpointArg & { since: string }>({
        query: ({ profileId, endpointId, since }) => ({
          url: `${hookUrl(profileId, endpointId)}/deliveries/resend-failed`,
          method: "POST",
          body: { since },
        }),
        argSchema: endpointArg.extend({ since: z.iso.datetime() }),
        rawResponseSchema: resentSchema,
        transformResponse: (data: { resent: number }) => data.resent,
        invalidatesTags: (_result, _error, { profileId, endpointId }) => [
          { type: DELIVERIES_TAG, id: endpointId },
          { type: PAYMENTS_TAG, id: profileId },
        ],
      }),
      sendTest: build.mutation<void, EndpointArg>({
        query: ({ profileId, endpointId }) => ({
          url: `${hookUrl(profileId, endpointId)}/test`,
          method: "POST",
        }),
        argSchema: endpointArg,
        invalidatesTags: (_result, _error, { profileId, endpointId }) => [
          { type: DELIVERIES_TAG, id: endpointId },
          { type: PAYMENTS_TAG, id: profileId },
        ],
      }),
    }),
  });

export const {
  useListEndpointsQuery,
  useSaveEndpointMutation,
  useDeleteEndpointMutation,
  useRevealSecretsMutation,
  useRotateSecretMutation,
  useListDeliveriesQuery,
  useResendDeliveryMutation,
  useResendFailedMutation,
  useSendTestMutation,
} = webhooksApi;
