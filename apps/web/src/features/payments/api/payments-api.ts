import { INVOICES_TAG } from "@/features/invoices/api/invoices-api";
import { PAYMENT_PAGE_SIZE } from "@/features/payments/constants/payments";
import {
  attentionPageSchema,
  paymentDetailSchema,
  paymentsPageSchema,
  reconciliationSchema,
} from "@/features/payments/schemas/payments";
import type {
  AttentionPage,
  Payment,
  PaymentDetail,
  PaymentFilters,
  PaymentPeriod,
  PaymentReconciliation,
} from "@/features/payments/types/payments";
import { apiSlice, PROFILE_MODE_TAG, profilePath } from "@/shared/api/api-slice";

const path = (profileId: string) => profilePath(profileId, "payments");
interface Query {
  profileId: string;
  filters?: PaymentFilters;
}
export const PAYMENTS_TAG = "Payments";
export const paymentsApi = apiSlice
  .enhanceEndpoints({ addTagTypes: [PAYMENTS_TAG, INVOICES_TAG] })
  .injectEndpoints({
    endpoints: (build) => ({
      getPayments: build.infiniteQuery<
        { items: Payment[]; nextCursor: string | null },
        Query,
        string | null
      >({
        infiniteQueryOptions: {
          initialPageParam: null,
          getNextPageParam: (last) => last.nextCursor,
        },
        query: ({ queryArg: { profileId, filters }, pageParam }) => ({
          url: path(profileId),
          params: {
            ...filters,
            limit: PAYMENT_PAGE_SIZE,
            ...(pageParam ? { cursor: pageParam } : {}),
          },
        }),
        responseSchema: paymentsPageSchema,
        // An invoice is a payment too: canceling, reopening or editing one changes its row here.
        providesTags: (_result, _error, { profileId }) => [
          { type: PAYMENTS_TAG, id: profileId },
          { type: INVOICES_TAG, id: profileId },
          { type: PROFILE_MODE_TAG, id: profileId },
        ],
      }),
      getPaymentAttention: build.infiniteQuery<AttentionPage, Query, string | null>({
        infiniteQueryOptions: {
          initialPageParam: null,
          getNextPageParam: (last) => last.nextCursor,
        },
        query: ({ queryArg: { profileId, filters }, pageParam }) => ({
          url: `${path(profileId)}/attention`,
          params: {
            ...filters,
            limit: PAYMENT_PAGE_SIZE,
            ...(pageParam ? { cursor: pageParam } : {}),
          },
        }),
        responseSchema: attentionPageSchema,
        providesTags: (_result, _error, { profileId }) => [
          { type: PAYMENTS_TAG, id: profileId },
          { type: PROFILE_MODE_TAG, id: profileId },
        ],
      }),
      getPayment: build.query<PaymentDetail, { profileId: string; paymentId: string }>({
        query: ({ profileId, paymentId }) => ({
          url: `${path(profileId)}/${encodeURIComponent(paymentId)}`,
          params: { view: "summary" },
        }),
        responseSchema: paymentDetailSchema,
        providesTags: (_result, _error, { profileId, paymentId }) => {
          const id = paymentId.toLowerCase();
          return [
            { type: PAYMENTS_TAG, id },
            { type: PAYMENTS_TAG, id: profileId },
            { type: INVOICES_TAG, id },
            { type: PROFILE_MODE_TAG, id: profileId },
          ];
        },
      }),
      getPaymentReconciliation: build.query<PaymentReconciliation, Query & PaymentPeriod>({
        query: ({ profileId, filters, ...period }) => ({
          url: `${path(profileId)}/reconciliation`,
          params: { ...filters, ...period },
        }),
        responseSchema: reconciliationSchema,
        providesTags: (_result, _error, { profileId }) => [
          { type: PAYMENTS_TAG, id: profileId },
          { type: PROFILE_MODE_TAG, id: profileId },
        ],
      }),
      exportPayments: build.query<string, Query & PaymentPeriod & { paymentId?: string }>({
        query: ({ profileId, filters, paymentId, ...period }) => ({
          url: paymentId
            ? `${path(profileId)}/${encodeURIComponent(paymentId)}/movements.csv`
            : `${path(profileId)}.csv`,
          params: { ...filters, ...period },
          responseHandler: (r) => (r.ok ? r.text() : r.json()),
        }),
        keepUnusedDataFor: 0,
      }),
    }),
  });
export const {
  useGetPaymentsInfiniteQuery,
  useGetPaymentAttentionInfiniteQuery,
  useGetPaymentQuery,
  useGetPaymentReconciliationQuery,
  useLazyExportPaymentsQuery,
} = paymentsApi;
