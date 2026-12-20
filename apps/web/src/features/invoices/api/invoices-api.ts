import { z } from "zod";
import { INVOICES_PAGE_SIZE } from "@/features/invoices/constants/invoices";
import {
  createInvoiceBodySchema,
  feeQuoteSchema,
  invoiceEventsSchema,
  invoiceSchema,
  invoicesPageSchema,
  owedListSchema,
  publicInvoiceSchema,
  recheckSchema,
  stoppedRemindersSchema,
} from "@/features/invoices/schemas/invoices";
import type {
  CreateInvoiceBody,
  FeeQuote,
  Invoice,
  InvoiceEvent,
  InvoicesPage,
  OwedList,
  PublicInvoice,
  Recheck,
  StoppedReminders,
} from "@/features/invoices/types/invoices";
import type { FeesPaidBy } from "@/features/profiles/types/profile";
import { apiSlice, PROFILE_MODE_TAG, profilePath } from "@/shared/api/api-slice";
import type { ApiPaymentState } from "@/shared/types/payment-state";

export const INVOICES_TAG = "Invoices";

const profileInvoices = (profileId: string) => profilePath(profileId, "invoices");
const invoiceTagId = (invoiceId: string) => invoiceId.toLowerCase();

export const invoicesApi = apiSlice
  .enhanceEndpoints({ addTagTypes: [INVOICES_TAG] })
  .injectEndpoints({
    endpoints: (build) => ({
      getInvoices: build.infiniteQuery<
        InvoicesPage,
        { profileId: string; state?: ApiPaymentState; q?: string },
        string | null
      >({
        infiniteQueryOptions: {
          initialPageParam: null,
          getNextPageParam: (last) => last.nextCursor,
        },
        query: ({ queryArg: { profileId, ...filters }, pageParam }) => ({
          url: profileInvoices(profileId),
          params: {
            limit: INVOICES_PAGE_SIZE,
            ...filters,
            ...(pageParam ? { cursor: pageParam } : {}),
          },
        }),
        responseSchema: invoicesPageSchema,
        providesTags: (_result, _error, { profileId }) => [
          { type: INVOICES_TAG, id: profileId },
          { type: PROFILE_MODE_TAG, id: profileId },
        ],
      }),
      /** Non-paginated read kept apart from getInvoices so checklist polling never refetches loaded pages. */
      getRecentInvoices: build.query<InvoicesPage, { profileId: string; limit?: number }>({
        query: ({ profileId, limit = INVOICES_PAGE_SIZE }) => ({
          url: profileInvoices(profileId),
          params: { limit },
        }),
        responseSchema: invoicesPageSchema,
        providesTags: (_result, _error, { profileId }) => [
          { type: INVOICES_TAG, id: profileId },
          { type: PROFILE_MODE_TAG, id: profileId },
        ],
      }),
      /** Public, by the pay link's token; without the client. */
      getInvoice: build.query<PublicInvoice, string>({
        query: (payToken) => `/v1/invoices/${encodeURIComponent(payToken)}`,
        responseSchema: publicInvoiceSchema,
        providesTags: (_result, _error, payToken) => [{ type: INVOICES_TAG, id: payToken }],
      }),
      /** With the client; 404 for another profile's invoice. */
      getProfileInvoice: build.query<
        Invoice,
        { profileId: string; invoiceId: string; summary?: boolean }
      >({
        query: ({ profileId, invoiceId, summary }) => ({
          url: `${profileInvoices(profileId)}/${encodeURIComponent(invoiceId)}`,
          params: summary ? { view: "summary" } : undefined,
        }),
        responseSchema: invoiceSchema,
        providesTags: (_result, _error, { profileId, invoiceId }) => [
          { type: INVOICES_TAG, id: invoiceTagId(invoiceId) },
          { type: PROFILE_MODE_TAG, id: profileId },
        ],
      }),
      /** Newest first. */
      getInvoiceEvents: build.query<InvoiceEvent[], string>({
        query: (profileId) => ({
          url: profilePath(profileId, "events"),
          params: { limit: 20 },
        }),
        rawResponseSchema: invoiceEventsSchema,
        transformResponse: (data: { items: InvoiceEvent[] }) => data.items,
        providesTags: (_result, _error, profileId) => [{ type: PROFILE_MODE_TAG, id: profileId }],
      }),
      getFees: build.query<
        FeeQuote,
        { profileId: string; storeId?: string; feesPaidBy: FeesPaidBy } & (
          | { amountUsd: string }
          | { chainId: number; token: string; amount: string }
        )
      >({
        query: ({ profileId, ...price }) => ({
          url: profilePath(profileId, "fees"),
          params: price,
        }),
        responseSchema: feeQuoteSchema,
        providesTags: (_result, _error, { profileId }) => [
          { type: PROFILE_MODE_TAG, id: profileId },
        ],
      }),
      getOwed: build.query<OwedList, string>({
        query: (profileId) => profilePath(profileId, "owed"),
        responseSchema: owedListSchema,
        providesTags: (_result, _error, profileId) => [
          { type: INVOICES_TAG, id: profileId },
          { type: PROFILE_MODE_TAG, id: profileId },
        ],
      }),
      /** 409 once money was seen or the checkout closed. */
      cancelInvoice: build.mutation<Invoice, { profileId: string; invoiceId: string }>({
        query: ({ profileId, invoiceId }) => ({
          url: `${profileInvoices(profileId)}/${encodeURIComponent(invoiceId)}/cancel`,
          method: "POST",
        }),
        responseSchema: invoiceSchema,
        invalidatesTags: (result, _error, { profileId, invoiceId }) => [
          { type: INVOICES_TAG, id: profileId },
          { type: INVOICES_TAG, id: invoiceTagId(invoiceId) },
          ...(result?.payToken ? [{ type: INVOICES_TAG, id: result.payToken } as const] : []),
        ],
      }),
      /** Once, while reopenUntil is set; 409 otherwise. */
      reopenInvoice: build.mutation<Invoice, { profileId: string; invoiceId: string }>({
        query: ({ profileId, invoiceId }) => ({
          url: `${profileInvoices(profileId)}/${encodeURIComponent(invoiceId)}/reopen`,
          method: "POST",
        }),
        responseSchema: invoiceSchema,
        invalidatesTags: (result, _error, { profileId, invoiceId }) => [
          { type: INVOICES_TAG, id: profileId },
          { type: INVOICES_TAG, id: invoiceTagId(invoiceId) },
          ...(result?.payToken ? [{ type: INVOICES_TAG, id: result.payToken } as const] : []),
        ],
      }),
      /** One email per idempotency key; 409 when it can't be sent, 429 past a send limit. */
      sendInvoice: build.mutation<
        Invoice,
        { profileId: string; invoiceId: string; idempotencyKey: string }
      >({
        // A day's limit is the answer, not something to wait out.
        extraOptions: { answerFirst: true },
        query: ({ profileId, invoiceId, idempotencyKey }) => ({
          url: `${profileInvoices(profileId)}/${encodeURIComponent(invoiceId)}/send`,
          method: "POST",
          headers: { "Idempotency-Key": idempotencyKey },
        }),
        responseSchema: invoiceSchema,
        invalidatesTags: (result, _error, { profileId, invoiceId }) => [
          { type: INVOICES_TAG, id: profileId },
          { type: INVOICES_TAG, id: invoiceTagId(invoiceId) },
          ...(result?.payToken ? [{ type: INVOICES_TAG, id: result.payToken } as const] : []),
        ],
      }),
      /** on is 409 once unpayable, without a due date or client email, or once the client stopped them. */
      setReminders: build.mutation<void, { profileId: string; invoiceId: string; on: boolean }>({
        query: ({ profileId, invoiceId, on }) => ({
          url: `${profileInvoices(profileId)}/${encodeURIComponent(invoiceId)}/reminders`,
          method: "PUT",
          body: { on },
        }),
        async onQueryStarted({ profileId, invoiceId, on }, { dispatch, getState, queryFulfilled }) {
          const id = invoiceTagId(invoiceId);
          const patches = invoicesApi.util
            .selectCachedArgsForQuery(getState(), "getProfileInvoice")
            .filter((arg) => arg.profileId === profileId && invoiceTagId(arg.invoiceId) === id)
            .map((arg) =>
              dispatch(
                invoicesApi.util.updateQueryData("getProfileInvoice", arg, (draft) => {
                  if (draft.reminders) draft.reminders.on = on;
                }),
              ),
            );
          try {
            await queryFulfilled;
          } catch {
            for (const patch of patches) patch.undo();
          }
        },
        invalidatesTags: (_result, _error, { profileId, invoiceId }) => [
          { type: INVOICES_TAG, id: profileId },
          { type: INVOICES_TAG, id: invoiceTagId(invoiceId) },
        ],
      }),
      /** The whole editable set; null clears a field. 409 when a locked one changes. */
      editInvoice: build.mutation<
        void,
        {
          profileId: string;
          invoiceId: string;
          body: {
            memo: string | null;
            clientEmail: string | null;
            returnUrl: string | null;
            reference: string | null;
            note: string | null;
            dueDate: string | null;
          };
        }
      >({
        query: ({ profileId, invoiceId, body }) => ({
          url: `${profileInvoices(profileId)}/${encodeURIComponent(invoiceId)}/details`,
          method: "PUT",
          body,
        }),
        async onQueryStarted(
          { profileId, invoiceId, body },
          { dispatch, getState, queryFulfilled },
        ) {
          const id = invoiceTagId(invoiceId);
          try {
            await queryFulfilled;
            for (const arg of invoicesApi.util.selectCachedArgsForQuery(
              getState(),
              "getProfileInvoice",
            )) {
              if (arg.profileId !== profileId || invoiceTagId(arg.invoiceId) !== id) continue;
              dispatch(
                invoicesApi.util.updateQueryData("getProfileInvoice", arg, (draft) => {
                  draft.memo = body.memo;
                  if (draft.client) draft.client.email = body.clientEmail;
                  draft.returnUrl = body.returnUrl;
                  draft.reference = body.reference;
                  draft.note = body.note;
                  draft.dueDate = body.dueDate;
                }),
              );
            }
          } catch {
            // Shown by the form.
          }
        },
        invalidatesTags: (_result, _error, { profileId, invoiceId }) => [
          { type: INVOICES_TAG, id: profileId },
          { type: INVOICES_TAG, id: invoiceTagId(invoiceId) },
        ],
      }),
      /** The same answer twice, also for an invoice that doesn't repeat. */
      stopRepeat: build.mutation<void, { profileId: string; invoiceId: string }>({
        query: ({ profileId, invoiceId }) => ({
          url: `${profileInvoices(profileId)}/${encodeURIComponent(invoiceId)}/repeat/stop`,
          method: "POST",
        }),
        invalidatesTags: (_result, _error, { profileId, invoiceId }) => [
          { type: INVOICES_TAG, id: profileId },
          { type: INVOICES_TAG, id: invoiceTagId(invoiceId) },
        ],
      }),
      /** Public; the same answer twice; 404 for a link that is not one. */
      stopReminders: build.mutation<StoppedReminders, string>({
        query: (token) => ({
          url: `/v1/reminders/${encodeURIComponent(token)}/stop`,
          method: "POST",
        }),
        responseSchema: stoppedRemindersSchema,
      }),
      /** Public; the API allows one per invoice every 5 minutes. */
      recheckInvoice: build.mutation<Recheck, string>({
        // Asked too soon is the answer: the page rests until the next check.
        extraOptions: { answerFirst: true },
        query: (payToken) => ({
          url: `/v1/invoices/${encodeURIComponent(payToken)}/recheck`,
          method: "POST",
        }),
        responseSchema: recheckSchema,
      }),
      /** Public; a refused count is not sent again. */
      countView: build.mutation<void, string>({
        extraOptions: { answerFirst: true },
        query: (payToken) => ({
          url: `/v1/invoices/${encodeURIComponent(payToken)}/views`,
          method: "POST",
        }),
      }),
      /** Public; 409 once the receipt went out. */
      setPayerEmail: build.mutation<{ email: string }, { payToken: string; email: string }>({
        query: ({ payToken, email }) => ({
          url: `/v1/invoices/${encodeURIComponent(payToken)}/payer-email`,
          method: "PUT",
          body: { email },
        }),
        responseSchema: z.object({ email: z.string() }),
      }),
      /** Public; 409 once money is seen, which the next read shows. */
      pickOption: build.mutation<void, { payToken: string; optionId: string }>({
        query: ({ payToken, optionId }) => ({
          url: `/v1/invoices/${encodeURIComponent(payToken)}/pick`,
          method: "PUT",
          body: { optionId },
        }),
      }),
      /** One invoice per idempotency key, so a retried request never makes two. */
      createInvoice: build.mutation<
        Invoice,
        { profileId: string; idempotencyKey: string; body: CreateInvoiceBody }
      >({
        query: ({ profileId, idempotencyKey, body }) => ({
          url: profileInvoices(profileId),
          method: "POST",
          headers: { "Idempotency-Key": idempotencyKey },
          body,
        }),
        argSchema: z.object({
          profileId: z.guid(),
          idempotencyKey: z.string().min(1),
          body: createInvoiceBodySchema,
        }),
        responseSchema: invoiceSchema,
        invalidatesTags: (_result, _error, { profileId, body }) =>
          body.replaces
            ? [
                { type: INVOICES_TAG, id: profileId },
                { type: INVOICES_TAG, id: invoiceTagId(body.replaces) },
              ]
            : [{ type: INVOICES_TAG, id: profileId }],
      }),
    }),
  });

export const {
  useGetInvoicesInfiniteQuery,
  useGetRecentInvoicesQuery,
  useGetInvoiceQuery,
  useGetProfileInvoiceQuery,
  useCreateInvoiceMutation,
  useCancelInvoiceMutation,
  useReopenInvoiceMutation,
  useSendInvoiceMutation,
  useSetRemindersMutation,
  useStopRepeatMutation,
  useStopRemindersMutation,
  useGetInvoiceEventsQuery,
  useGetOwedQuery,
  useGetFeesQuery,
  useRecheckInvoiceMutation,
  useSetPayerEmailMutation,
  usePickOptionMutation,
  useCountViewMutation,
  useEditInvoiceMutation,
} = invoicesApi;
