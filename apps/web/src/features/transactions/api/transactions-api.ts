import {
  TRANSACTION_CLASSES,
  TRANSACTIONS_PAGE_SIZE,
} from "@/features/transactions/constants/transactions";
import {
  recordsCurrencySchema,
  transactionsPageSchema,
} from "@/features/transactions/schemas/transactions";
import type {
  RecordsCurrencySetting,
  Transaction,
  TransactionDirection,
  TransactionLabel,
  TransactionsPage,
} from "@/features/transactions/types/transactions";
import { apiSlice, PROFILE_MODE_TAG, profilePath } from "@/shared/api/api-slice";

const TRANSACTIONS_TAG = "Transactions";
const RECORDS_CURRENCY_TAG = "RecordsCurrency";

export const recordsCurrencySaveKey = (profileId: string): string =>
  `records-currency:${profileId}`;

export const transactionsApi = apiSlice
  .enhanceEndpoints({ addTagTypes: [TRANSACTIONS_TAG, RECORDS_CURRENCY_TAG] })
  .injectEndpoints({
    endpoints: (build) => ({
      getTransactions: build.query<
        TransactionsPage,
        { profileId: string; limit: number; direction?: TransactionDirection; q?: string }
      >({
        query: ({ profileId, ...params }) => ({
          url: profilePath(profileId, "transactions"),
          params,
        }),
        responseSchema: transactionsPageSchema,
        providesTags: (_result, _error, { profileId }) => [
          { type: TRANSACTIONS_TAG, id: profileId },
          { type: PROFILE_MODE_TAG, id: profileId },
        ],
      }),
      getTransactionPages: build.infiniteQuery<
        TransactionsPage,
        { profileId: string; direction?: TransactionDirection; q?: string },
        string | null
      >({
        infiniteQueryOptions: {
          initialPageParam: null,
          getNextPageParam: (last) => last.nextCursor,
        },
        query: ({ queryArg: { profileId, ...params }, pageParam }) => ({
          url: profilePath(profileId, "transactions"),
          params: {
            ...params,
            limit: TRANSACTIONS_PAGE_SIZE,
            ...(pageParam ? { cursor: pageParam } : {}),
          },
        }),
        responseSchema: transactionsPageSchema,
        providesTags: (_result, _error, { profileId }) => [
          { type: TRANSACTIONS_TAG, id: profileId },
          { type: PROFILE_MODE_TAG, id: profileId },
        ],
      }),
      labelTransaction: build.mutation<
        void,
        { profileId: string; transaction: Transaction; label: TransactionLabel | null }
      >({
        query: ({ profileId, transaction: t, label }) => ({
          url: profilePath(profileId, `transactions/${t.chainId}/${t.txHash}/${t.logIndex}/label`),
          method: "PUT",
          body: { label },
        }),
        async onQueryStarted(
          { profileId, transaction: target, label },
          { dispatch, getState, queryFulfilled },
        ) {
          const next = label ?? TRANSACTION_CLASSES.unclassified;
          const matches = (t: Transaction) =>
            t.chainId === target.chainId &&
            t.txHash === target.txHash &&
            t.logIndex === target.logIndex;
          const state = getState();
          const patches = [
            ...transactionsApi.util
              .selectCachedArgsForQuery(state, "getTransactions")
              .filter((arg) => arg.profileId === profileId)
              .map((arg) =>
                dispatch(
                  transactionsApi.util.updateQueryData("getTransactions", arg, (draft) => {
                    const row = draft.items.find(matches);
                    if (row) row.classification = next;
                  }),
                ),
              ),
            ...transactionsApi.util
              .selectCachedArgsForQuery(state, "getTransactionPages")
              .filter((arg) => arg.profileId === profileId)
              .map((arg) =>
                dispatch(
                  transactionsApi.util.updateQueryData("getTransactionPages", arg, (draft) => {
                    for (const page of draft.pages) {
                      const row = page.items.find(matches);
                      if (row) row.classification = next;
                    }
                  }),
                ),
              ),
          ];
          try {
            await queryFulfilled;
          } catch {
            for (const patch of patches) patch.undo();
          }
        },
        invalidatesTags: (_result, _error, { profileId }) => [
          { type: TRANSACTIONS_TAG, id: profileId },
        ],
      }),
      getRecordsCurrency: build.query<RecordsCurrencySetting, string>({
        query: (profileId) => profilePath(profileId, "records-currency"),
        responseSchema: recordsCurrencySchema,
        providesTags: (_result, _error, profileId) => [
          { type: RECORDS_CURRENCY_TAG, id: profileId },
        ],
      }),
      setRecordsCurrency: build.mutation<void, { profileId: string } & RecordsCurrencySetting>({
        query: ({ profileId, currency }) => ({
          url: profilePath(profileId, "records-currency"),
          method: "PUT",
          body: { currency },
        }),
        invalidatesTags: (_result, _error, { profileId }) => [
          { type: TRANSACTIONS_TAG, id: profileId },
          { type: RECORDS_CURRENCY_TAG, id: profileId },
        ],
      }),
      // An object URL the caller saves and revokes, so no file sits in the store.
      downloadStatement: build.mutation<string, { profileId: string; from: string; to: string }>({
        query: ({ profileId, from, to }) => ({
          url: profilePath(profileId, "statement.pdf"),
          params: { from, to },
          responseHandler: async (response) =>
            response.ok ? URL.createObjectURL(await response.blob()) : response.json(),
        }),
      }),
      exportTransactions: build.query<string, { profileId: string; from?: string; to?: string }>({
        query: ({ profileId, ...params }) => ({
          url: profilePath(profileId, "transactions.csv"),
          params,
          responseHandler: (response) => (response.ok ? response.text() : response.json()),
        }),
        keepUnusedDataFor: 0,
      }),
    }),
  });

export const {
  useGetTransactionsQuery,
  useGetTransactionPagesInfiniteQuery,
  useLabelTransactionMutation,
  useLazyExportTransactionsQuery,
  useGetRecordsCurrencyQuery,
  useSetRecordsCurrencyMutation,
  useDownloadStatementMutation,
} = transactionsApi;
