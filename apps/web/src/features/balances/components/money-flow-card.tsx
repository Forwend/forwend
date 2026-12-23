"use client";

import { Card } from "@forwend/ui-web";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { useMemo } from "react";
import { HISTORY_FIELDS } from "@/features/balances/constants/balance-history";
import { BALANCES_COPY } from "@/features/balances/constants/balances-copy";
import { usePricedHistory } from "@/features/balances/hooks/use-priced-balances";
import { historySeries, seriesTotal } from "@/features/balances/lib/balance-history";
import { LoadError } from "@/shared/components/load-error";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { usdText } from "@/shared/lib/money";

const DAYS = 30;
const FLOWS = [
  { field: HISTORY_FIELDS.received, label: BALANCES_COPY.moneyIn, Icon: ArrowDownLeft },
  { field: HISTORY_FIELDS.sent, label: BALANCES_COPY.moneyOut, Icon: ArrowUpRight },
] as const;

export interface MoneyFlowCardProps {
  profileId: string;
}

export function MoneyFlowCard({ profileId }: MoneyFlowCardProps) {
  const history = usePricedHistory(profileId, DAYS);
  const { data, prices } = history;
  const totals = useMemo(
    () =>
      data &&
      FLOWS.map(({ field }) => {
        const series = historySeries(data, field, prices);
        return series ? usdText(seriesTotal(series)) : "—";
      }),
    [data, prices],
  );
  return (
    <Card
      id="flow-title"
      title={BALANCES_COPY.moneyFlow}
      description={BALANCES_COPY.pastMonth}
      className="flex flex-col phone:order-2"
    >
      {!totals && history.isError ? (
        <LoadError message={BALANCES_COPY.historyFailed} onRetry={() => void history.refetch()} />
      ) : (
        <dl
          aria-busy={!totals}
          className="grid flex-1 grid-cols-2 divide-x divide-line xl:grid-cols-1 xl:grid-rows-2 xl:divide-x-0 xl:divide-y"
        >
          {FLOWS.map(({ field, label, Icon }, i) => (
            <div
              key={field}
              className="flex flex-col gap-1 pr-4 last:pl-4 xl:justify-center xl:py-4 xl:pr-0 xl:last:pl-0"
            >
              <dt className="flex items-center gap-1.5 text-sm text-muted">
                <Icon aria-hidden className="size-[var(--fw-icon-sm)]" />
                {label}
              </dt>
              <dd className="text-lg font-medium tracking-tight text-ink tabular-nums">
                {totals?.[i] ?? <LineSkeleton className="w-24" />}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
}
