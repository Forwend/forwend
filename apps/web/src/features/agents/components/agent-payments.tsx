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
  Tooltip,
  TABLE_CELL_WIDE_CLASSES as WIDE,
} from "@forwend/ui-web";
import { Bot } from "lucide-react";
import { agentsApi, useListAgentPaymentsInfiniteQuery } from "@/features/agents/api/agents-api";
import { AGENTS_COPY as COPY } from "@/features/agents/constants/agents-copy";
import { routeAddress } from "@/features/agents/lib/agents";
import type { AgentPayment } from "@/features/agents/types/agents";
import { AssetIcon } from "@/shared/components/chains/asset-icon";
import { ExplorerLink } from "@/shared/components/chains/explorer-link";
import { LoadError } from "@/shared/components/load-error";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { LIVE_QUERY } from "@/shared/config/refresh";
import { chainName } from "@/shared/lib/chains";
import { dateTime, shortDate } from "@/shared/lib/dates";
import { amountText } from "@/shared/lib/money";

export interface AgentPaymentsProps {
  profileId: string;
}

/** What the agent paid for: the route's description, else its address. */
function paidFor(p: AgentPayment): string {
  return p.resource.description || routeAddress(p.resource.url);
}

/** The agents' settling and settled payments, newest first. */
export function AgentPayments({ profileId }: AgentPaymentsProps) {
  const cached = agentsApi.endpoints.listAgentPayments.useInfiniteQueryState(profileId);
  const pages = cached.currentData?.pages.length ?? 1;
  const list = useListAgentPaymentsInfiniteQuery(profileId, {
    ...LIVE_QUERY,
    pollingInterval: pages > 1 ? 0 : LIVE_QUERY.pollingInterval,
  });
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
                <th scope="col" className="w-36 text-right">
                  {COPY.columns.amount}
                </th>
                <th scope="col" className="w-40">
                  {COPY.columns.network}
                </th>
                <th scope="col" className="w-36">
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
                      <span className="block truncate font-medium text-ink">{paidFor(p)}</span>
                      {p.resource.description ? (
                        <span className="hidden truncate text-xs text-muted @3xl:block">
                          {routeAddress(p.resource.url)}
                        </span>
                      ) : null}
                      {/* Each fact wraps whole, never inside an address or an amount. */}
                      <span
                        className={cx(
                          NARROW,
                          "[&>*]:mr-3 [&>*]:inline-block [&>*]:whitespace-nowrap",
                        )}
                      >
                        <span className="tabular-nums text-ink phone:hidden!">{amount}</span>
                        <span>{chainName(p.chainId)}</span>
                        <WalletTip address={p.payer} />
                        <span>{shortDate(p.createdAt)}</span>
                      </span>
                    </td>
                    <td className={WIDE}>
                      <span className="flex items-center justify-end gap-2 whitespace-nowrap tabular-nums text-ink">
                        <AssetIcon chainId={p.chainId} symbol={p.symbol} />
                        {amount}
                      </span>
                    </td>
                    <td className={WIDE}>
                      <span className="flex min-w-0 items-center gap-2 text-muted">
                        <AssetIcon chainId={p.chainId} />
                        <span className="truncate">{chainName(p.chainId)}</span>
                      </span>
                    </td>
                    <td className={WIDE}>
                      <WalletTip address={p.payer} />
                    </td>
                    <td
                      className={cx(WIDE, "whitespace-nowrap text-muted tabular-nums")}
                      title={dateTime(p.createdAt)}
                    >
                      {shortDate(p.createdAt)}
                    </td>
                    <td className="w-24 phone:w-28">
                      <div className="flex justify-end phone:flex-col phone:items-end phone:pr-1">
                        <span className="hidden font-semibold whitespace-nowrap text-ink tabular-nums phone:block">
                          {amount}
                        </span>
                        {p.status === "settling" ? (
                          <span data-status>
                            <Badge tone={TONES.warning}>{COPY.settling}</Badge>
                          </span>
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
                className="phone:w-full"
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
        <li key={i} className="flex h-14 items-center gap-6 px-4 phone:h-17 sm:px-5">
          <span>
            <LineSkeleton className="w-40" />
            <LineSkeleton size="text-xs phone:text-sm @3xl:hidden" className="w-48" />
          </span>
          <Skeleton className="hidden h-4 w-24 @3xl:block" />
          <Skeleton className="ml-auto h-4 w-16" />
        </li>
      ))}
    </ul>
  );
}

/** The agent's wallet, short; its full address opens on hover, focus or a tap. */
function WalletTip({ address }: { address: string }) {
  return (
    <Tooltip content={address}>
      <button
        type="button"
        className="rounded-sm font-mono text-xs text-muted underline decoration-line decoration-dotted underline-offset-4 outline-none hover:text-ink focus-visible:outline-2 focus-visible:outline-focus"
      >
        {shortAddress(address)}
      </button>
    </Tooltip>
  );
}
