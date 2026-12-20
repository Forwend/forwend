import { z } from "zod";
import { invoicesApi } from "@/features/invoices/api/invoices-api";
import { LINKS_PAGE_SIZE } from "@/features/links/constants/links";
import {
  linkBodySchema,
  linkPayArgSchema,
  linkPaySchema,
  linkSchema,
  linksPageSchema,
  publicLinkSchema,
} from "@/features/links/schemas/links";
import type {
  Link,
  LinkBody,
  LinkPay,
  LinkPayArg,
  LinksPage,
  PublicLink,
} from "@/features/links/types/links";
import { apiSlice, PROFILE_MODE_TAG, profilePath } from "@/shared/api/api-slice";

const LINKS_TAG = "Links";

const linksUrl = (profileId: string) => profilePath(profileId, "links");

export const linksApi = apiSlice.enhanceEndpoints({ addTagTypes: [LINKS_TAG] }).injectEndpoints({
  endpoints: (build) => ({
    listLinks: build.infiniteQuery<LinksPage, string, string | null>({
      infiniteQueryOptions: {
        initialPageParam: null,
        getNextPageParam: (last) => last.nextCursor,
      },
      query: ({ queryArg: profileId, pageParam }) => ({
        url: linksUrl(profileId),
        params: { limit: LINKS_PAGE_SIZE, ...(pageParam ? { cursor: pageParam } : {}) },
      }),
      responseSchema: linksPageSchema,
      providesTags: (_result, _error, profileId) => [
        { type: LINKS_TAG, id: profileId },
        { type: PROFILE_MODE_TAG, id: profileId },
      ],
    }),
    getLink: build.query<Link, { profileId: string; linkId: string }>({
      query: ({ profileId, linkId }) => `${linksUrl(profileId)}/${encodeURIComponent(linkId)}`,
      responseSchema: linkSchema,
      providesTags: (_result, _error, { profileId, linkId }) => [
        { type: LINKS_TAG, id: linkId },
        { type: PROFILE_MODE_TAG, id: profileId },
      ],
    }),
    /** PUT to an id the browser picks, so a retried save makes one link (as a store). */
    saveLink: build.mutation<void, { profileId: string; linkId: string; body: LinkBody }>({
      query: ({ profileId, linkId, body }) => ({
        url: `${linksUrl(profileId)}/${encodeURIComponent(linkId)}`,
        method: "PUT",
        body,
      }),
      argSchema: z.object({ profileId: z.guid(), linkId: z.guid(), body: linkBodySchema }),
      invalidatesTags: (_result, _error, { profileId, linkId }) => [
        { type: LINKS_TAG, id: profileId },
        { type: LINKS_TAG, id: linkId },
      ],
    }),
    getPublicLink: build.query<PublicLink, string>({
      query: (slug) => `/v1/links/${encodeURIComponent(slug)}`,
      responseSchema: publicLinkSchema,
    }),
    countLinkVisit: build.mutation<void, string>({
      extraOptions: { answerFirst: true },
      query: (slug) => ({ url: `/v1/links/${encodeURIComponent(slug)}/visits`, method: "POST" }),
    }),
    payLink: build.mutation<LinkPay, LinkPayArg>({
      extraOptions: { answerFirst: true },
      query: ({ slug, amountUsd, expectedAmountUsd, expectedVersion, idempotencyKey }) => ({
        url: `/v1/links/${encodeURIComponent(slug)}/pay`,
        method: "POST",
        body: { ...(amountUsd ? { amountUsd } : {}), expectedAmountUsd, expectedVersion },
        headers: { "Idempotency-Key": idempotencyKey },
      }),
      argSchema: linkPayArgSchema,
      responseSchema: linkPaySchema,
      // The checkout shares this page's store, so the pay page opens from this answer.
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(invoicesApi.util.upsertQueryData("getInvoice", data.payToken, data));
        } catch {
          // Shown by the checkout.
        }
      },
    }),
  }),
});

export const {
  useListLinksInfiniteQuery,
  useGetLinkQuery,
  useSaveLinkMutation,
  useGetPublicLinkQuery,
  useCountLinkVisitMutation,
  usePayLinkMutation,
} = linksApi;
