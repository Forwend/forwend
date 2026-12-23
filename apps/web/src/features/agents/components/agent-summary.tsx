"use client";

import { cx } from "@forwend/ui-web";
import { useGetAgentSummaryQuery } from "@/features/agents/api/agents-api";
import { SUMMARY_DAYS } from "@/features/agents/constants/agents";
import { AGENTS_COPY as COPY } from "@/features/agents/constants/agents-copy";
import { routeAddress } from "@/features/agents/lib/agents";
import type { AgentTotals } from "@/features/agents/types/agents";
import { usdFigure } from "@/features/balances/lib/balances";
import { useGetPricesQuery } from "@/features/prices/api/prices-api";
import { PRICES_QUERY } from "@/features/prices/constants/prices";
import { totalUsdCents } from "@/features/prices/lib/prices";
import type { TokenPrice } from "@/features/prices/types/prices";
import { LoadError } from "@/shared/components/load-error";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { LIVE_QUERY } from "@/shared/config/refresh";
import { MONEY_COPY } from "@/shared/constants/money-copy";

export interface AgentSummaryProps {
  profileId: string;
}

// At market prices, as every total in the app; a token without a price leaves the figure unknown, never 0.
function usd(prices: readonly TokenPrice[], totals: AgentTotals, payments: number): string | null {
  const cents = totalUsdCents(
    prices,
    totals.map((t) => ({ ...t, baseUnits: BigInt(t.amount) })),
  );
  return cents === null ? null : usdFigure(cents, payments > 0);
}

function Usd({ value }: { value: string | null }) {
  return value === null ? (
    "—"
  ) : (
    <>
      {value}
      <span className="text-sm font-normal text-muted phone:ml-1 phone:tracking-normal">
        {" "}
        {MONEY_COPY.usd}
      </span>
    </>
  );
}

/** Settled agent payments of today, 7 and 30 UTC days, and the routes paid most in 30. */
export function AgentSummary({ profileId }: AgentSummaryProps) {
  const summary = useGetAgentSummaryQuery(profileId, LIVE_QUERY);
  const priced = useGetPricesQuery(undefined, PRICES_QUERY);
  if (summary.isError && !summary.currentData) {
    return (
      <LoadError
        message={COPY.summaryFailed}
        retrying={summary.isFetching}
        onRetry={() => void summary.refetch()}
      />
    );
  }
  // The sums wait for the prices, so a figure never reads unknown for prices on their way.
  const data = priced.isLoading ? undefined : summary.currentData;
  const prices = priced.currentData?.prices ?? [];
  return (
    <section aria-label={COPY.summary} className="flex flex-col gap-6 phone:-order-1">
      {/* Stacked on phones, where three amounts side by side would be cut off. */}
      <dl className="fw-panel grid divide-y divide-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {SUMMARY_DAYS.map((days, i) => {
          const period = data?.periods.find((p) => p.days === days);
          return (
            <div
              key={days}
              className={cx(
                "flex min-w-0 flex-col gap-1 px-4 py-4 sm:px-5",
                i === 0
                  ? "phone:pt-0"
                  : "phone:grid phone:grid-cols-[1fr_auto] phone:items-center phone:gap-y-0 phone:py-2.5",
              )}
            >
              <dt className="text-sm text-muted">{COPY.periods[days]}</dt>
              {period ? (
                <>
                  <dd
                    className={cx(
                      "text-2xl font-medium tracking-tight break-words text-ink tabular-nums",
                      i === 0
                        ? "phone:text-4xl phone:tracking-tighter"
                        : "phone:row-span-2 phone:text-lg",
                    )}
                  >
                    <Usd value={usd(prices, period.amounts, period.payments)} />
                  </dd>
                  <dd className="text-xs text-muted tabular-nums">
                    {COPY.payments(period.payments)}
                  </dd>
                </>
              ) : (
                <>
                  <dd aria-hidden className={i === 0 ? undefined : "phone:row-span-2"}>
                    <LineSkeleton
                      size={i === 0 ? "text-2xl phone:text-4xl" : "text-2xl phone:text-lg"}
                      className={i === 0 ? "w-20 phone:w-36" : "w-20"}
                    />
                  </dd>
                  <dd aria-hidden>
                    <LineSkeleton size="text-xs" className="w-16" />
                  </dd>
                </>
              )}
            </div>
          );
        })}
      </dl>
      {!data || data.routes.length > 0 ? (
        <section aria-labelledby="agent-top-routes" className="fw-panel">
          <div className="fw-panel-head flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 id="agent-top-routes" className="text-base font-semibold text-ink">
              {COPY.topRoutes}
            </h2>
            <p className="text-xs text-muted">{COPY.topRoutesNote}</p>
          </div>
          <ol aria-labelledby="agent-top-routes" className="divide-y divide-line">
            {data ? null : <RoutesSkeleton />}
            {data?.routes.map((route) => (
              <li
                key={route.url}
                className="flex items-center justify-between gap-4 px-4 py-3 text-sm sm:px-5"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium text-ink">
                    {route.description || routeAddress(route.url)}
                  </span>
                  {route.description ? (
                    <span className="block truncate text-xs text-muted">
                      {routeAddress(route.url)}
                    </span>
                  ) : null}
                </span>
                <span className="flex shrink-0 flex-col items-end tabular-nums">
                  <span className="text-ink">
                    <Usd value={usd(prices, route.amounts, route.payments)} />
                  </span>
                  <span className="text-xs text-muted">{COPY.payments(route.payments)}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </section>
  );
}

function RoutesSkeleton() {
  return [0, 1, 2].map((i) => (
    <li
      key={i}
      aria-hidden
      className="flex items-center justify-between gap-4 px-4 py-3 text-sm sm:px-5"
    >
      <span>
        <LineSkeleton className="w-24" />
        <LineSkeleton size="text-xs" className="w-36" />
      </span>
      <span className="flex flex-col items-end">
        <LineSkeleton className="w-16" />
        <LineSkeleton size="text-xs" className="w-20" />
      </span>
    </li>
  ));
}
