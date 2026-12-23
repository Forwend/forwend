import { BigAmount, Skeleton } from "@forwend/ui-web";
import type { ReactNode } from "react";
import { ChangeText } from "@/features/analytics/components/change-text";
import { VolumeChart } from "@/features/analytics/components/volume-chart";
import { ANALYTICS_COPY as COPY } from "@/features/analytics/constants/analytics-copy";
import { countText, shareText, shortSlot, volumeText } from "@/features/analytics/lib/analytics";
import type { Analytics, AnalyticsRange } from "@/features/analytics/types/analytics";
import { usdFigure } from "@/features/balances/lib/balances";
import { MONEY_COPY } from "@/shared/constants/money-copy";
import { formatUsd, usdCents } from "@/shared/lib/money";

export interface PhoneVolumeProps {
  data: Analytics | undefined; // undefined while it loads
  range: AnalyticsRange;
  periods: ReactNode;
}

/** The phone's lead, in the shape of the balance on Home: one figure, its change, the bars, the period, four facts. */
export function PhoneVolume({ data, range: asked, periods }: PhoneVolumeProps) {
  const range = data?.range ?? asked;
  const f = data?.figures;
  const busiest = data?.busy[0];
  const facts: readonly (readonly [string, string | undefined])[] = [
    [COPY.payments, f && countText(f.payments)],
    [COPY.average, f && (f.payments > 0 ? volumeText(f.averageUsd, true) : "—")],
    [COPY.paidRate, f && (f.paidBasisPoints === null ? "—" : shareText(f.paidBasisPoints, false))],
    [COPY.busiestTime, data && (busiest ? shortSlot(busiest.weekday, busiest.hour) : "—")],
  ];
  return (
    <section aria-label={COPY.volume} className="flex flex-col gap-3">
      {f ? (
        <div className="flex flex-col items-start gap-1.5">
          <BigAmount
            value={
              f.volumeUsd === null
                ? "—"
                : usdFigure(usdCents(f.volumeUsd), f.payments > 0, formatUsd)
            }
            unit={MONEY_COPY.usd}
            className="text-[length:clamp(2.25rem,16.5vw,4rem)] leading-none"
          />
          {f.volumeUsd === null ? (
            <p className="text-sm text-muted">{COPY.noPrice}</p>
          ) : data.change.volume === null ? null : (
            <p className="flex min-h-7 flex-wrap items-center gap-x-2 text-note">
              <ChangeText basisPoints={data.change.volume} />
              <span className="text-muted">{COPY.than[range]}</span>
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-[clamp(2.25rem,16.5vw,4rem)] w-56 max-w-full" />
          <Skeleton className="h-7 w-48 max-w-full" />
        </div>
      )}
      <div className="h-44">
        {data ? (
          <VolumeChart series={data.series} range={range} />
        ) : (
          <Skeleton className="h-full" />
        )}
      </div>
      {periods}
      <dl className="mt-1 flex flex-col">
        {facts.map(([term, value]) => (
          <div key={term} className="flex min-h-11 items-center justify-between gap-4 text-base">
            <dt className="text-muted">{term}</dt>
            <dd className="font-medium text-ink tabular-nums">
              {value ?? <Skeleton className="h-5 w-20" />}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
