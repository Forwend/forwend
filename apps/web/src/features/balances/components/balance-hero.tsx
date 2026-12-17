"use client";

import { Skeleton } from "@forwend/ui-web";
import { BalanceArt } from "@/features/balances/components/balance-art";
import { BalanceChange } from "@/features/balances/components/balance-change";
import { BalanceFigure } from "@/features/balances/components/balance-figure";
import { MoneyActions } from "@/features/balances/components/money-actions";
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
  onRetry: () => void;
  onReceive: () => void;
  onRequest: () => void;
  onSend: (() => void) | null;
  onTransfer: (() => void) | null;
}

export function BalanceHero({
  profileId,
  balances,
  failed,
  onRetry,
  onReceive,
  onRequest,
  onSend,
  onTransfer,
}: BalanceHeroProps) {
  const history = usePricedHistory(profileId, HISTORY_RANGES[DEFAULT_RANGE]);
  const series = history.currentData
    ? historySeries(history.currentData, HISTORY_FIELDS.balances, history.prices)
    : null;

  return (
    <section
      aria-labelledby="balance-title"
      className="relative isolate -mx-4 -mt-4 flex min-h-80 flex-col overflow-hidden border-b border-line bg-surface sm:mx-0 sm:mt-0 sm:min-h-64 sm:rounded-lg sm:border xl:self-start"
    >
      <BalanceArt />

      <div className="flex flex-1 flex-col items-center gap-6 px-4 py-8 sm:items-start sm:p-6">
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
              onRetry={onRetry}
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
        <div className="mt-auto w-full">
          <MoneyActions
            onReceive={onReceive}
            onRequest={onRequest}
            onSend={onSend}
            onTransfer={onTransfer}
          />
        </div>
      </div>
    </section>
  );
}
