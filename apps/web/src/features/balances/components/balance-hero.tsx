"use client";

import { cx, Skeleton } from "@forwend/ui-web";
import { type ReactNode, useMemo, useState } from "react";
import { BalanceArt } from "@/features/balances/components/balance-art";
import { BalanceChange } from "@/features/balances/components/balance-change";
import { BalanceFigure, PendingHeld } from "@/features/balances/components/balance-figure";
import type { ChartReading } from "@/features/balances/components/charts/balance-chart";
import { LiveChart } from "@/features/balances/components/charts/live-chart";
import {
  DEFAULT_RANGE,
  HISTORY_FIELDS,
  HISTORY_RANGES,
} from "@/features/balances/constants/balance-history";
import { BALANCES_COPY } from "@/features/balances/constants/balances-copy";
import { usePricedHistory } from "@/features/balances/hooks/use-priced-balances";
import { historySeries } from "@/features/balances/lib/balance-history";
import type { HistoryRange } from "@/features/balances/types/balance-history";
import type { Balances } from "@/features/balances/types/balances";

export interface BalanceHeroProps {
  profileId: string;
  balances: Balances | null;
  failed: boolean;
  retrying: boolean;
  onRetry: () => void;
  pending?: boolean;
  actions: ReactNode;
  className?: string;
}

/**
 * The balance over its actions: a card from small screens up. A phone draws the balance line
 * between them, and a finger on the line reads that day's balance in the figure's place.
 */
export function BalanceHero({
  profileId,
  balances,
  failed,
  retrying,
  onRetry,
  pending,
  actions,
  className,
}: BalanceHeroProps) {
  const [range, setRange] = useState<HistoryRange>(DEFAULT_RANGE);
  const [reading, setReading] = useState<ChartReading | null>(null);
  const history = usePricedHistory(profileId, HISTORY_RANGES[range]);
  const line = useMemo(
    () =>
      history.data ? historySeries(history.data, HISTORY_FIELDS.balances, history.prices) : null,
    [history.data, history.prices],
  );
  // The change waits for its own range; the line keeps the last one meanwhile.
  const series = history.currentData ? line : null;

  return (
    <section
      aria-labelledby="balance-title"
      className={cx(
        "relative isolate -mx-4 -mt-6 flex flex-col overflow-hidden border-b border-line bg-surface pb-24 phone:-mt-3 phone:border-0 phone:bg-transparent phone:pb-0 sm:mx-0 sm:mt-0 sm:min-h-64 sm:rounded-lg sm:border sm:pb-0",
        className,
      )}
    >
      <BalanceArt className="phone:hidden" />

      <div className="flex flex-1 flex-col items-center gap-6 px-4 pt-8 sm:items-start sm:p-5 phone:items-stretch phone:gap-3 phone:px-0 phone:pt-2">
        <div className="@container flex w-full flex-col items-center gap-2 sm:max-w-md sm:items-start phone:items-start phone:gap-1 phone:px-4">
          <h2 id="balance-title" className="text-sm text-muted">
            {BALANCES_COPY.totalBalance}
          </h2>
          <div
            aria-busy={!balances && !failed}
            className="flex w-full flex-col items-center gap-1.5 sm:items-start phone:items-start"
          >
            <BalanceFigure
              balances={balances}
              prices={history.prices}
              failed={failed}
              retrying={retrying}
              onRetry={onRetry}
              pending={pending}
              reading={reading?.cents}
              change={
                reading ? (
                  <p className="inline-flex h-7 items-center rounded-sm bg-surface-2 px-2 text-note font-medium text-ink">
                    {reading.day}
                  </p>
                ) : series ? (
                  <BalanceChange series={series} range={range} />
                ) : history.currentData || history.isError ? null : (
                  <Skeleton className="h-5 w-40 phone:h-7 phone:rounded-sm" />
                )
              }
            />
          </div>
        </div>
        {/* Without the balance, its own error stands alone. */}
        <div className={failed && !balances ? "hidden" : "hidden phone:block"}>
          <LiveChart
            series={line}
            label={BALANCES_COPY.balanceOver(BALANCES_COPY.rangeNames[range])}
            range={range}
            onRange={setRange}
            onRead={setReading}
            loading={!history.data}
            fetching={history.isFetching && !history.currentData}
            failed={history.isError && !history.currentData}
            onRetry={() => void history.refetch()}
          />
        </div>
        <div className="mt-auto w-full phone:mt-0 phone:px-4">{actions}</div>
        {balances && pending !== false ? (
          <PendingHeld rows balances={balances} prices={history.prices} />
        ) : null}
      </div>
    </section>
  );
}
