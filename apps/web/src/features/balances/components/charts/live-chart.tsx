"use client";

import { SegmentedControl, Skeleton } from "@forwend/ui-web";
import {
  BalanceChart,
  type ChartReading,
} from "@/features/balances/components/charts/balance-chart";
import { EmptyChart } from "@/features/balances/components/charts/empty-chart";
import { HISTORY_RANGES, RANGE_OPTIONS } from "@/features/balances/constants/balance-history";
import { BALANCES_COPY } from "@/features/balances/constants/balances-copy";
import type { HistoryRange, HistorySeries } from "@/features/balances/types/balance-history";
import { LoadError } from "@/shared/components/load-error";

export interface LiveChartProps {
  series: HistorySeries | null; // the last range's, kept while the next loads
  label: string;
  range: HistoryRange;
  onRange: (range: HistoryRange) => void;
  onRead: (reading: ChartReading | null) => void;
  loading: boolean;
  fetching: boolean;
  failed: boolean;
  onRetry: () => void;
}

/** A phone page's lead: its line, then its periods. The page's figure shows the day being read. */
export function LiveChart({
  series,
  label,
  range,
  onRange,
  onRead,
  loading,
  fetching,
  failed,
  onRetry,
}: LiveChartProps) {
  return (
    <div className="flex flex-col gap-2">
      <div className={failed ? undefined : "mx-4 h-34"}>
        {failed ? (
          <LoadError message={BALANCES_COPY.historyFailed} onRetry={onRetry} />
        ) : loading ? (
          <Skeleton className="h-full rounded-none opacity-40" />
        ) : !series ? (
          <EmptyChart days={HISTORY_RANGES[range]}>
            <p className="m-auto text-center text-sm text-muted">
              {BALANCES_COPY.historyUnavailable}
            </p>
          </EmptyChart>
        ) : (
          <BalanceChart
            series={series}
            label={label}
            onRead={onRead}
            className={`h-full transition-opacity duration-[var(--fw-duration-base)] ${fetching ? "opacity-60" : ""}`}
          />
        )}
      </div>
      <div className="px-4">
        <SegmentedControl
          label={BALANCES_COPY.chartRange}
          options={RANGE_OPTIONS}
          value={range}
          onValueChange={onRange}
        />
      </div>
    </div>
  );
}
