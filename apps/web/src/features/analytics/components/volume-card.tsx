import { Card, Skeleton } from "@forwend/ui-web";
import type { ReactNode } from "react";
import { ChangeText } from "@/features/analytics/components/change-text";
import { VolumeChart } from "@/features/analytics/components/volume-chart";
import { ANALYTICS_COPY as COPY } from "@/features/analytics/constants/analytics-copy";
import { countText, shareText, volumeText } from "@/features/analytics/lib/analytics";
import type { Analytics, AnalyticsRange } from "@/features/analytics/types/analytics";
import { usdFigure } from "@/features/balances/lib/balances";
import { MONEY_COPY } from "@/shared/constants/money-copy";
import { formatUsd, usdCents } from "@/shared/lib/money";

export interface VolumeCardProps {
  data: Analytics | undefined; // undefined while it loads
  range: AnalyticsRange; // the one asked: while it loads, data may still be the last one's
}

/** The page's lead: the volume, its bars beside the period before, and the three figures that explain it. */
export function VolumeCard({ data, range: asked }: VolumeCardProps) {
  const range = data?.range ?? asked;
  const f = data?.figures;
  return (
    <Card
      id="analytics-volume"
      title={COPY.volume}
      description={COPY.volumeHint}
      action={
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          <Legend mark="bg-ink">{COPY.now[range]}</Legend>
          <Legend mark="bg-ink/24">{COPY.before[range]}</Legend>
        </ul>
      }
      actionBelow
    >
      {data && f ? (
        <div className="flex min-h-18 flex-col gap-1">
          <p className="text-amount-lg font-medium tracking-tight break-words text-ink tabular-nums">
            {f.volumeUsd === null ? (
              "—"
            ) : (
              <>
                {usdFigure(usdCents(f.volumeUsd), f.payments > 0, formatUsd)}{" "}
                <span className="text-sm font-normal tracking-normal text-subtle">
                  {MONEY_COPY.usd}
                </span>
              </>
            )}
          </p>
          {f.volumeUsd === null ? (
            <p className="text-sm text-muted">{COPY.noPrice}</p>
          ) : data.change.volume === null ? null : (
            <p className="flex flex-wrap items-center gap-x-1.5 text-sm">
              <ChangeText basisPoints={data.change.volume} />
              <span className="text-muted">{COPY.than[range]}</span>
            </p>
          )}
        </div>
      ) : (
        <div className="flex min-h-18 flex-col gap-2">
          <Skeleton className="h-10 w-56 max-w-full" />
          <Skeleton className="h-5 w-48 max-w-full" />
        </div>
      )}
      <div className="mt-4 h-48 sm:h-64">
        {data ? (
          <VolumeChart series={data.series} range={range} />
        ) : (
          <Skeleton className="h-full" />
        )}
      </div>
      <dl className="mt-4 divide-y divide-line border-t border-line sm:grid sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:pt-4">
        <Figure label={COPY.payments} value={f && countText(f.payments)}>
          <ChangeText basisPoints={data?.change.payments ?? null} />
        </Figure>
        <Figure
          label={COPY.average}
          value={f && (f.payments > 0 ? volumeText(f.averageUsd, true) : "—")}
        >
          <ChangeText basisPoints={data?.change.average ?? null} />
        </Figure>
        <Figure
          label={COPY.paidRate}
          value={f && (f.paidBasisPoints === null ? "—" : shareText(f.paidBasisPoints, false))}
        >
          {f && f.started > 0 ? (
            <span className="text-muted tabular-nums">
              {COPY.paidOf(countText(f.startedPaid), countText(f.started))}
            </span>
          ) : null}
          <ChangeText basisPoints={data?.change.paid ?? null} points />
        </Figure>
      </dl>
    </Card>
  );
}

function Legend({ mark, children }: { mark: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-1.5">
      <span aria-hidden className={`size-2 rounded-pill ${mark}`} />
      {children}
    </li>
  );
}

/** A row on phones, a column from small screens up. */
function Figure({
  label,
  value,
  children,
}: {
  label: string;
  value: string | undefined; // undefined while it loads
  children: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3 last:pb-0 sm:flex-col sm:justify-start sm:gap-1 sm:px-5 sm:py-0 sm:first:pl-0 sm:last:pr-0">
      <dt className="shrink-0 text-sm text-muted">{label}</dt>
      <dd className="flex min-w-0 flex-col items-end gap-0.5 sm:items-start">
        {value === undefined ? (
          <Skeleton className="h-7 w-24" />
        ) : (
          <span className="text-lg font-medium tracking-tight text-ink tabular-nums">{value}</span>
        )}
        <span className="flex min-h-4 flex-wrap justify-end gap-x-2 text-xs sm:justify-start">
          {children}
        </span>
      </dd>
    </div>
  );
}
