"use client";

import {
  Badge,
  Button,
  cx,
  EmptyState,
  TABLE_CELL_NARROW_CLASSES as NARROW,
  TABLE_ROW_COMPACT_CLASSES as ROW,
  Skeleton,
  shortAddress,
  TABLE_HEAD_CLASSES,
  TONES,
  TABLE_CELL_WIDE_CLASSES as WIDE,
} from "@forwend/ui-web";
import { Bot } from "lucide-react";
import { useListAgentPaymentsInfiniteQuery } from "@/features/agents/api/agents-api";
import { AGENTS_COPY as COPY } from "@/features/agents/constants/agents-copy";
import type { AgentPayment } from "@/features/agents/types/agents";
import { ExplorerLink } from "@/shared/components/chains/explorer-link";
import { LoadError } from "@/shared/components/load-error";
import { chainName } from "@/shared/lib/chains";
import { dateTime, shortDate } from "@/shared/lib/dates";
import { amountText } from "@/shared/lib/money";

export interface AgentPaymentsProps {
  profileId: string;
}

/** What the agent paid for: the route's description, else its address without the scheme. */
function paidFor(p: AgentPayment): string {
  return p.resource.description || p.resource.url.replace(/^https?:\/\//, "");
}

/** The agents' settling and settled payments, newest first. */
export function AgentPayments({ profileId }: AgentPaymentsProps) {
  const list = useListAgentPaymentsInfiniteQuery(profileId);
  if (list.isError && !list.currentData) {
    return (
      <LoadError
        message={COPY.loadFailed}
        retrying={list.isFetching}
        onRetry={() => void list.refetch()}
      />
    );
  }
  const payments = list.currentData?.pages.flatMap((page) => page.items);
  return (
    <section aria-labelledby="agent-payments" className="fw-panel @container">
      <div className="fw-panel-head">
        <h2 id="agent-payments" className="text-base font-semibold text-ink">
          {COPY.paymentsTitle}
        </h2>
      </div>
      {!payments ? (
        <PaymentsSkeleton />
      ) : payments.length === 0 ? (
        <EmptyState compact icon={Bot} title={COPY.empty} description={COPY.emptyBody} />
      ) : (
        <>
          <table className="w-full table-fixed text-sm">
            <thead className="hidden @3xl:table-header-group">
              <tr className={TABLE_HEAD_CLASSES}>
                <th scope="col">{COPY.columns.paidFor}</th>
                <th scope="col" className="w-32 text-right">
                  {COPY.columns.amount}
                </th>
                <th scope="col" className="w-36">
                  {COPY.columns.network}
                </th>
                <th scope="col" className="w-32">
                  {COPY.columns.agent}
                </th>
                <th scope="col" className="w-28">
                  {COPY.columns.date}
                </th>
                <th scope="col" className="w-24">
                  <span className="sr-only">{COPY.columns.transaction}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {payments.map((p) => {
                const amount = amountText(BigInt(p.amount), p);
                return (
                  <tr key={p.paymentId} className={ROW}>
                    <td>
                      <span className="block truncate font-medium text-ink" title={p.resource.url}>
                        {paidFor(p)}
                      </span>
                      {/* Each fact wraps whole, never inside an address or an amount. */}
                      <span
                        className={cx(
                          NARROW,
                          "[&>*]:mr-3 [&>*]:inline-block [&>*]:whitespace-nowrap",
                        )}
                      >
                        <span className="tabular-nums text-ink">{amount}</span>
                        <span>{chainName(p.chainId)}</span>
                        <code className="font-mono" title={p.payer}>
                          {shortAddress(p.payer)}
                        </code>
                        <span>{shortDate(p.createdAt)}</span>
                      </span>
                    </td>
                    <td className={cx(WIDE, "text-right whitespace-nowrap tabular-nums text-ink")}>
                      {amount}
                    </td>
                    <td className={cx(WIDE, "truncate text-muted")}>{chainName(p.chainId)}</td>
                    <td className={cx(WIDE, "truncate")}>
                      <code className="font-mono text-xs text-muted" title={p.payer}>
                        {shortAddress(p.payer)}
                      </code>
                    </td>
                    <td
                      className={cx(WIDE, "whitespace-nowrap text-muted tabular-nums")}
                      title={dateTime(p.createdAt)}
                    >
                      {shortDate(p.createdAt)}
                    </td>
                    <td className="w-24">
                      <div className="flex justify-end">
                        {p.status === "settling" ? (
                          <Badge tone={TONES.warning}>{COPY.settling}</Badge>
                        ) : p.txHash ? (
                          <ExplorerLink chainId={p.chainId} txHash={p.txHash} />
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {list.hasNextPage ? (
            <div className="flex justify-center border-t border-line px-4 py-3">
              <Button
                variant="secondary"
                size="sm"
                loading={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                {COPY.loadMore}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

function PaymentsSkeleton() {
  return (
    <ul aria-hidden className="divide-y divide-line">
      {[0, 1, 2].map((i) => (
        <li key={i} className="flex h-14 items-center gap-6 px-4 sm:px-5">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="hidden h-4 w-24 @3xl:block" />
          <Skeleton className="ml-auto h-4 w-16" />
        </li>
      ))}
    </ul>
  );
}
