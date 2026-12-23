"use client";

import { ANALYTICS_COPY as COPY } from "@/features/analytics/constants/analytics-copy";
import { axisLabel, countText, pointLabel, volumeText } from "@/features/analytics/lib/analytics";
import type { AnalyticsPoint, AnalyticsRange } from "@/features/analytics/types/analytics";
import { ChartTip } from "@/shared/components/chart-tip";
import { USD_DECIMALS } from "@/shared/constants/money";
import { useChart } from "@/shared/hooks/use-chart";
import { PHONE_QUERY, useMediaQuery } from "@/shared/hooks/use-media-query";
import { usdCents } from "@/shared/lib/money";

const FOOT = 28; // the dates under the plot
const HEAD = 8;
const GAP = 2;
const BAR_MAX = 24;
const BEFORE_MAX = 40;
const NOW_PART = 0.56; // the bar in front, so the one behind shows on both sides
const TIGHT = 18; // a phone fills slots narrower than this, so no bar turns into a hairline
const LABEL_ROOM = 56; // a slot this wide has room for its own date

// Geometry only: shown amounts are always formatted from the API's text.
const height = (usd: string | null) => (usd ? Number(usdCents(usd)) / 10 ** USD_DECIMALS : 0);

/** A bar standing on the baseline: round at the top, square at its foot. */
function bar(center: number, width: number, top: number, base: number): string {
  const r = Math.min(4, width / 2, base - top);
  const left = center - width / 2;
  return `M${left},${base}V${top + r}q0,${-r} ${r},${-r}h${width - 2 * r}q${r},0 ${r},${r}V${base}Z`;
}

export interface VolumeChartProps {
  series: readonly AnalyticsPoint[];
  range: AnalyticsRange;
}

/** Each day, week or month as a bar, in front of the same one of the period before. */
export function VolumeChart({ series, range }: VolumeChartProps) {
  const n = series.length;
  const slot = (width: number) => width / Math.max(n, 1);
  const x = (i: number, width: number) => (i + 0.5) * slot(width);
  const chart = useChart((width) => series.map((_, i) => x(i, width)));
  const { width } = chart;
  const base = chart.height - FOOT;
  const most = Math.max(...series.flatMap((p) => [height(p.volumeUsd), height(p.beforeUsd)]), 0);
  // The smallest sale still shows.
  const y = (value: number) => base - Math.max(2, (value / (most || 1)) * (base - HEAD));
  // A phone leaves the period before to the change over the bars.
  const phone = useMediaQuery(PHONE_QUERY);
  const beforeWidth = Math.min(slot(width) - GAP, BEFORE_MAX);
  const nowWidth =
    phone && slot(width) < TIGHT ? beforeWidth : Math.min(beforeWidth * NOW_PART, BAR_MAX);
  const labeled =
    slot(width) >= LABEL_ROOM ? series.map((_, i) => i) : [0, Math.floor((n - 1) / 2), n - 1];
  const active = chart.active !== null && chart.active < n ? chart.active : null;
  const point = active === null ? undefined : series[active];

  const lines = (p: AnalyticsPoint) =>
    [
      volumeText(p.volumeUsd, p.payments > 0),
      COPY.paymentCount(p.payments, countText(p.payments)),
      COPY.beforeAmount(volumeText(p.beforeUsd, false)),
    ] as const;

  return (
    <div ref={chart.ref} className="relative h-full">
      {width > 0 && base > HEAD ? (
        <svg
          width={width}
          height={chart.height}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the arrow keys move the readout across the bars
          tabIndex={0}
          role="img"
          aria-label={`${COPY.chartLabel} ${COPY.chartKeys}`}
          className="absolute inset-0 block touch-pan-y overflow-visible rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
          {...chart.handlers}
        >
          <g className="motion-safe:animate-[fw-fade-in_var(--fw-duration-slow)_var(--fw-ease-out)]">
            {series.map((p, i) => {
              const now = height(p.volumeUsd);
              const before = height(p.beforeUsd);
              return (
                <g
                  key={p.start}
                  opacity={active === null || active === i ? 1 : 0.4}
                  className="transition-opacity duration-[var(--fw-duration-fast)]"
                >
                  {before > 0 && !phone ? (
                    <path
                      d={bar(x(i, width), beforeWidth, y(before), base)}
                      fill="var(--fw-ink)"
                      fillOpacity="0.24"
                    />
                  ) : null}
                  {now > 0 ? (
                    <path d={bar(x(i, width), nowWidth, y(now), base)} fill="var(--fw-ink)" />
                  ) : null}
                </g>
              );
            })}
          </g>
          <line x1="0" x2={width} y1={base} y2={base} stroke="var(--fw-line)" />
          {labeled.map((i) => {
            const p = series[i];
            const own = labeled.length === n;
            return p ? (
              <text
                key={p.start}
                x={own || (i > 0 && i < n - 1) ? x(i, width) : i === 0 ? 0 : width}
                y={chart.height - 6}
                textAnchor={own || (i > 0 && i < n - 1) ? "middle" : i === 0 ? "start" : "end"}
                className="fill-muted text-2xs"
              >
                {axisLabel(p.start, range)}
              </text>
            ) : null;
          })}
        </svg>
      ) : null}
      {point && active !== null ? (
        <ChartTip
          left={x(active, width)}
          top={y(Math.max(height(point.volumeUsd), height(point.beforeUsd)))}
          width={width}
        >
          <span className="text-sm font-medium whitespace-nowrap text-ink tabular-nums">
            {lines(point)[0]}
          </span>
          <span className="text-xs whitespace-nowrap text-ink tabular-nums">{lines(point)[1]}</span>
          <span className="text-xs whitespace-nowrap text-muted tabular-nums">
            {lines(point)[2]}
          </span>
          <span className="text-xs whitespace-nowrap text-muted">
            {pointLabel(point.start, range)}
          </span>
        </ChartTip>
      ) : null}
      <p aria-live="polite" className="sr-only">
        {point && chart.announce
          ? `${pointLabel(point.start, range)}: ${lines(point).join(", ")}`
          : ""}
      </p>
      <div className="sr-only">
        <table>
          <caption>{COPY.chartLabel}</caption>
          <tbody>
            {series.map((p) => (
              <tr key={p.start}>
                <th scope="row">{pointLabel(p.start, range)}</th>
                <td>{lines(p).join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
