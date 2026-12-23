import { TrendingDown, TrendingUp } from "lucide-react";
import { BALANCES_COPY } from "@/features/balances/constants/balances-copy";
import { seriesChange } from "@/features/balances/lib/balance-history";
import type { HistoryRange, HistorySeries } from "@/features/balances/types/balance-history";
import { usdText } from "@/shared/lib/money";

// Phones show it as a tag.
const TAG =
  "phone:inline-flex phone:h-7 phone:items-center phone:rounded-sm phone:px-2 phone:text-note";

export function BalanceChange({ series, range }: { series: HistorySeries; range: HistoryRange }) {
  const change = seriesChange(series);
  const rangeName = BALANCES_COPY.rangeNames[range];
  if (change === 0n) {
    return (
      <p className={`text-sm text-muted phone:bg-surface-2 ${TAG}`}>
        {BALANCES_COPY.noChange(rangeName)}
      </p>
    );
  }
  const up = change > 0n;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <p
      className={`flex items-center gap-1.5 text-sm phone:font-medium ${up ? "phone:bg-success-soft phone:text-success" : "phone:bg-danger-soft phone:text-danger"} ${TAG}`}
    >
      <span className={`inline-flex items-center gap-1 ${up ? "text-success" : "text-danger"}`}>
        <Icon aria-hidden className="size-[var(--fw-icon-sm)]" />
        <span className="tabular-nums">
          {up ? "+" : "−"}
          {usdText(change < 0n ? -change : change)}
        </span>
      </span>
      <span className="text-muted phone:text-inherit">{rangeName}</span>
    </p>
  );
}
