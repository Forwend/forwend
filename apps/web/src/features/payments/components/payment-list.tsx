"use client";
import { Button, EmptyState } from "@forwend/ui-web";
import { ArrowLeftRight, ChevronRight, CircleCheck, Webhook } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  paymentsApi,
  useGetPaymentAttentionInfiniteQuery,
  useGetPaymentsInfiniteQuery,
} from "@/features/payments/api/payments-api";
import {
  PaymentsTable,
  PaymentsTableSkeleton,
} from "@/features/payments/components/payments-table";
import { PAYMENTS_COPY as COPY } from "@/features/payments/constants/payments-copy";
import type { PaymentFilters } from "@/features/payments/types/payments";
import { LoadError } from "@/shared/components/load-error";
import { NoMatch } from "@/shared/components/no-match";
import { LIVE_QUERY, SLOW_LIVE_QUERY } from "@/shared/config/refresh";
import { APP_ROUTES } from "@/shared/config/routes";

export interface PaymentListProps {
  profileId: string;
  filters?: PaymentFilters;
  attention?: boolean;
  showStore?: boolean;
  filtered?: boolean;
  onClear?: () => void;
  narrowed?: string;
  empty?: { title: string; text: string; action?: ReactNode };
  emptyAction?: ReactNode;
  head?: ReactNode;
}

export function PaymentList({
  profileId,
  filters,
  attention = false,
  showStore,
  filtered,
  onClear,
  narrowed,
  empty,
  emptyAction,
  head,
}: PaymentListProps) {
  const queryArg = { profileId, filters };
  // Polling refetches every loaded page, so the list stays live only while it shows its first page.
  const cachedAll = paymentsApi.endpoints.getPayments.useInfiniteQueryState(queryArg);
  const cachedIssues = paymentsApi.endpoints.getPaymentAttention.useInfiniteQueryState(queryArg);
  const pages = (attention ? cachedIssues : cachedAll).currentData?.pages.length ?? 1;
  const live = { ...LIVE_QUERY, pollingInterval: pages > 1 ? 0 : LIVE_QUERY.pollingInterval };
  const all = useGetPaymentsInfiniteQuery(queryArg, { ...live, skip: attention });
  const issues = useGetPaymentAttentionInfiniteQuery(queryArg, {
    ...SLOW_LIVE_QUERY,
    pollingInterval: pages > 1 ? 0 : SLOW_LIVE_QUERY.pollingInterval,
    skip: !attention,
  });
  const list = attention ? issues : all;
  const data = list.currentData ?? (list.isFetching ? list.data : undefined);
  const stale = !list.currentData && Boolean(data);
  const rows = data?.pages.flatMap((page) => page.items) ?? [];
  const endpoints = attention ? issues.currentData?.pages[0] : undefined;
  const none = rows.length === 0 && !filtered && !attention;

  if (!data) {
    return (
      <>
        {head}
        {list.isError ? (
          <LoadError
            page={!empty}
            message={COPY.failed}
            onRetry={() => void list.refetch()}
            retrying={list.isFetching}
          />
        ) : (
          <PaymentsTableSkeleton attention={attention} showStore={showStore} />
        )}
      </>
    );
  }
  return (
    <>
      {none ? null : head}
      <div
        aria-busy={stale || undefined}
        className={`flex flex-col gap-4 transition-opacity duration-[var(--fw-duration-fast)] ${stale ? "opacity-60" : ""}`}
      >
        {list.error ? (
          <LoadError
            inline
            message={COPY.stale}
            onRetry={() => void list.refetch()}
            retrying={list.isFetching}
          />
        ) : null}
        {rows.length === 0 ? (
          filtered && onClear ? (
            <NoMatch
              onClear={onClear}
              page={!empty}
              title={COPY.noMatchTitle}
              description={narrowed}
            />
          ) : attention ? (
            <EmptyState
              page
              icon={CircleCheck}
              title={COPY.attentionEmptyTitle}
              description={COPY.attentionEmptyText}
            />
          ) : (
            <EmptyState
              page={!empty}
              icon={ArrowLeftRight}
              title={empty?.title ?? COPY.emptyTitle}
              description={empty?.text ?? COPY.emptyText}
              action={empty ? empty.action : emptyAction}
            />
          )
        ) : (
          <PaymentsTable
            rows={rows}
            attention={attention}
            showStore={showStore}
            footer={
              list.hasNextPage ? (
                <div className="flex items-center justify-between gap-3 text-sm text-muted">
                  {COPY.shown(rows.length)}
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={list.isFetchingNextPage}
                    onClick={() => void list.fetchNextPage()}
                  >
                    {COPY.more}
                  </Button>
                </div>
              ) : undefined
            }
          />
        )}
        {endpoints?.webhooks.length ? (
          <>
            <Link
              href={APP_ROUTES.developers}
              className="hidden items-center gap-3 rounded-lg border border-line px-4 py-3 outline-none active:bg-surface-2 focus-visible:outline-2 focus-visible:outline-focus phone:order-first phone:flex"
            >
              <Webhook aria-hidden className="size-[var(--fw-icon-md)] shrink-0 text-warning" />
              <span className="min-w-0 flex-1 text-row font-medium text-ink">
                {COPY.webhooksFailing(
                  endpoints.webhooks.reduce((n, w) => n + w.failed + w.disabledPending, 0),
                )}
              </span>
              <ChevronRight aria-hidden className="size-[var(--fw-icon-sm)] shrink-0 text-muted" />
            </Link>
            <section aria-labelledby="endpoint-problems" className="fw-panel phone:hidden">
              <div className="fw-panel-head phone:flex-col phone:items-start phone:gap-0.5">
                <h2 id="endpoint-problems" className="font-medium text-ink phone:font-semibold">
                  {COPY.webhooks}
                </h2>
                <p className="ml-auto text-xs text-muted phone:ml-0 phone:text-sm">
                  {COPY.webhooksNote}
                </p>
              </div>
              <ul className="divide-y divide-line">
                {endpoints.webhooks.map((endpoint) => (
                  <li
                    key={endpoint.endpointId}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm phone:text-base sm:px-5"
                  >
                    <span className="flex flex-wrap gap-x-3">
                      <span className="text-ink">{endpoint.description || COPY.webhookName}</span>
                      <span className="text-muted">
                        {COPY.webhookFailed(endpoint.failed, endpoint.disabledPending)}
                      </span>
                    </span>
                    <Link
                      href={APP_ROUTES.developers}
                      className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink"
                    >
                      {COPY.checkWebhooks}
                    </Link>
                  </li>
                ))}
              </ul>
              {endpoints.webhooksTruncated ? (
                <p className="border-t border-line px-4 py-2.5 text-sm text-muted sm:px-5">
                  {COPY.moreWebhooks}
                </p>
              ) : null}
            </section>
          </>
        ) : null}
      </div>
    </>
  );
}
