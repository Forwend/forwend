"use client";

import { cx, Skeleton } from "@forwend/ui-web";
import { type ReactNode, useMemo } from "react";
import { BalanceArt } from "@/features/balances/components/balance-art";
import { BalanceChange } from "@/features/balances/components/balance-change";
import { BalanceFigure } from "@/features/balances/components/balance-figure";
import {
  DEFAULT_RANGE,
  HISTORY_FIELDS,
  HISTORY_RANGES,
} from "@/features/balances/constants/balance-history";
import { BALANCES_COPY } from "@/features/balances/constants/balances-copy";
import { usePricedHistory } from "@/features/balances/hooks/use-priced-balances";
import { historySeries } from "@/features/balances/lib/balance-history";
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

/** The overview's balance: edge to edge on phones, a card from small screens up. Each profile kind brings its actions. */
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
  const history = usePricedHistory(profileId, HISTORY_RANGES[DEFAULT_RANGE]);
  const series = useMemo(
    () =>
      history.currentData
        ? historySeries(history.currentData, HISTORY_FIELDS.balances, history.prices)
        : null,
    [history.currentData, history.prices],
  );

  return (
    <section
      aria-labelledby="balance-title"
      className={cx(
        "relative isolate -mx-4 -mt-6 flex flex-col overflow-hidden border-b border-line bg-surface pb-24 sm:mx-0 sm:mt-0 sm:min-h-64 sm:rounded-lg sm:border sm:pb-0",
        className,
      )}
    >
      <BalanceArt />

      <div className="flex flex-1 flex-col items-center gap-6 px-4 pt-8 sm:items-start sm:p-5">
        <div className="@container flex w-full flex-col items-center gap-2 sm:max-w-md sm:items-start">
          <h2 id="balance-title" className="text-sm text-muted">
            {BALANCES_COPY.totalBalance}
          </h2>
          <div
            aria-busy={!balances && !failed}
            className="flex w-full flex-col items-center gap-1.5 sm:items-start"
          >
            <BalanceFigure
              balances={balances}
              prices={history.prices}
              failed={failed}
              retrying={retrying}
              onRetry={onRetry}
              pending={pending}
              change={
                series ? (
                  <BalanceChange series={series} />
                ) : history.currentData || history.isError ? null : (
                  <Skeleton className="h-5 w-40" />
                )
              }
            />
          </div>
        </div>
        <div className="mt-auto w-full">{actions}</div>
      </div>
    </section>
  );
}
