"use client";

import { memo, useEffect, useId, useMemo } from "react";
import { BALANCES_COPY } from "@/features/balances/constants/balances-copy";
import { smoothPath, toNumber } from "@/features/balances/lib/chart";
import type { HistorySeries } from "@/features/balances/types/balance-history";
import { ChartTip } from "@/shared/components/chart-tip";
import { USD_DECIMALS } from "@/shared/constants/money";
import { useChart } from "@/shared/hooks/use-chart";
import { usdText } from "@/shared/lib/money";

// A point is the end of a UTC day (00:00 the next day), labeled with the day it closes.
const DAY = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const DAY_MS = 86_400_000;

function dayLabel(series: HistorySeries, index: number): string {
  if (index === series.dates.length - 1) return BALANCES_COPY.today;
  const date = series.dates[index];
  return date ? DAY.format(new Date(date.getTime() - DAY_MS / 2)) : "";
}

function amountLabel(series: HistorySeries, index: number): string {
  return usdText(series.values[index] ?? 0n);
}

const PAD = { top: 16, right: 10, bottom: 28, left: 10 } as const;
const PAD_COMPACT = { top: 14, right: 8, bottom: 22, left: 8 } as const;
// A phone page's lead: the line fills the page's width, with room for the live dot.
const PAD_BLEED = { top: 14, right: 5, bottom: 0, left: 0 } as const;
const HEADROOM = 1.12;

export interface ChartReading {
  day: string;
  cents: bigint;
}

export interface BalanceChartProps {
  series: HistorySeries;
  label: string;
  compact?: boolean;
  className?: string;
  readoutNote?: (index: number) => string;
  /** Draws edge to edge with no labels of its own, and hands each day it reads to the page's figure. */
  onRead?: (reading: ChartReading | null) => void;
}

export function BalanceChart({
  series,
  label,
  compact = false,
  className,
  readoutNote,
  onRead,
}: BalanceChartProps) {
  const id = useId();
  const bleed = Boolean(onRead);
  const pad = bleed ? PAD_BLEED : compact ? PAD_COMPACT : PAD;
  const ground = bleed ? "var(--fw-bg)" : "var(--fw-surface)";
  const count = series.values.length;
  const x = (i: number, width: number) =>
    pad.left + (count < 2 ? 0 : (i / (count - 1)) * (width - pad.left - pad.right));
  const chart = useChart((width) => series.values.map((_, i) => x(i, width)));
  const { width, height, active } = chart;

  const { numbers, top, low } = useMemo(() => {
    const nums = series.values.map((v) => toNumber(v, USD_DECIMALS));
    const high = Math.max(...nums, 0);
    // From 0, so the line's height is the real amount. Edge to edge it has no axis and zooms in on the change.
    const least = Math.min(...nums);
    const from = bleed ? Math.max(0, least - (high - least || high) * 0.5) : 0;
    return { numbers: nums, low: from, top: bleed ? high || 1 : high * HEADROOM || 1 };
  }, [series, bleed]);
  const y = (n: number) =>
    pad.top + (1 - (n - low) / (top - low)) * (height - pad.top - pad.bottom);
  const { line, area } = useMemo(() => {
    if (width <= 0 || height <= 0) return { line: "", area: "" };
    const n = numbers.length;
    const xAt = (i: number) =>
      pad.left + (n < 2 ? 0 : (i / (n - 1)) * (width - pad.left - pad.right));
    const yAt = (v: number) =>
      pad.top + (1 - (v - low) / (top - low)) * (height - pad.top - pad.bottom);
    const l = smoothPath(numbers.map((v, i) => [xAt(i), yAt(v)] as const));
    const base = (height - pad.bottom).toFixed(1);
    return {
      line: l,
      area: `${l}H${xAt(n - 1).toFixed(1)}V${base}H${xAt(0).toFixed(1)}Z`,
    };
  }, [numbers, top, low, width, height, pad]);
  const dates = bleed
    ? []
    : count > 2 && !compact
      ? [0, Math.floor((count - 1) / 2), count - 1]
      : [0, count - 1];
  const point = active !== null && active < count ? active : null;
  useEffect(() => {
    onRead?.(
      point === null ? null : { day: dayLabel(series, point), cents: series.values[point] ?? 0n },
    );
  }, [onRead, point, series]);
  const pointX = point === null ? 0 : x(point, width);
  const pointY = point === null ? 0 : y(numbers[point] ?? 0);
  const lastX = x(count - 1, width);
  const lastY = y(numbers[count - 1] ?? 0);

  return (
    <div ref={chart.ref} className={`relative ${className ?? ""}`}>
      {width > 0 && height > 0 ? (
        <svg
          width={width}
          height={height}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the arrow keys move the readout across the days
          tabIndex={0}
          role="img"
          aria-label={`${label}. ${BALANCES_COPY.chartKeys}`}
          className="absolute inset-0 block touch-pan-y overflow-visible rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
          {...chart.handlers}
          {...(bleed
            ? {
                // A lifted finger goes back to today; only the keyboard keeps a reading.
                onPointerUp: chart.handlers.onPointerCancel,
                onFocus: (event) => {
                  if (event.currentTarget.matches(":focus-visible")) chart.handlers.onFocus();
                },
              }
            : undefined)}
        >
          <defs>
            <linearGradient id={`${id}-wash`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--fw-ink)" stopOpacity="0.16" />
              <stop offset="70%" stopColor="var(--fw-ink)" stopOpacity="0.03" />
              <stop offset="100%" stopColor="var(--fw-ink)" stopOpacity="0" />
            </linearGradient>
            <clipPath id={`${id}-past`}>
              <rect x="0" y="0" width={point === null ? width : pointX} height={height} />
            </clipPath>
          </defs>
          {dates.map((i, n) => (
            <text
              key={i}
              x={x(i, width)}
              y={height - (compact ? 4 : 6)}
              textAnchor={n === 0 ? "start" : n === dates.length - 1 ? "end" : "middle"}
              stroke="var(--fw-surface)"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeOpacity="0.8"
              paintOrder="stroke"
              className="fill-muted text-2xs"
            >
              {dayLabel(series, i)}
            </text>
          ))}
          <path
            d={area}
            fill={`url(#${id}-wash)`}
            className="motion-safe:animate-[fw-fade-in_var(--fw-duration-slower)_var(--fw-ease-out)_both]"
          />
          {point === null ? null : (
            <path
              d={line}
              fill="none"
              stroke="var(--fw-ink)"
              strokeOpacity="0.22"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}
          <path
            d={line}
            pathLength={1}
            clipPath={`url(#${id}-past)`}
            fill="none"
            stroke="var(--fw-ink)"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeDasharray="1"
            className="motion-safe:animate-[fw-draw-in_calc(var(--fw-duration-slower)*1.3)_var(--fw-ease-out)_both]"
          />
          {point === null ? (
            <g>
              <circle
                cx={lastX}
                cy={lastY}
                r="4"
                fill="var(--fw-accent)"
                style={{ transformOrigin: `${lastX}px ${lastY}px` }}
                className="motion-safe:animate-[fw-halo_2.4s_var(--fw-ease-out)_1.2s_infinite]"
              />
              <circle
                cx={lastX}
                cy={lastY}
                r="4"
                fill="var(--fw-accent)"
                stroke={ground}
                strokeWidth="2"
              />
            </g>
          ) : (
            <g>
              <line
                x1={pointX}
                x2={pointX}
                y1={pointY}
                y2={height - pad.bottom}
                stroke="var(--fw-ink)"
                strokeOpacity="0.28"
                strokeDasharray="2 3"
              />
              <circle cx={pointX} cy={pointY} r="9" fill="var(--fw-accent)" fillOpacity="0.16" />
              <circle
                cx={pointX}
                cy={pointY}
                r="4.5"
                fill="var(--fw-accent)"
                stroke={ground}
                strokeWidth="2"
              />
            </g>
          )}
        </svg>
      ) : null}
      <ChartReadout
        series={series}
        label={label}
        active={point}
        announce={chart.announce}
        left={pointX}
        top={pointY}
        width={width}
        note={readoutNote}
        quiet={bleed}
      />
    </div>
  );
}

interface ChartReadoutProps {
  series: HistorySeries;
  label: string;
  active: number | null;
  announce: boolean;
  left: number;
  top?: number;
  width: number;
  note?: (index: number) => string;
  quiet?: boolean; // the page's own figure shows the reading
}

function ChartReadout({
  series,
  label,
  active,
  announce,
  left,
  top = 0,
  width,
  note,
  quiet = false,
}: ChartReadoutProps) {
  return (
    <>
      {active === null || quiet ? null : (
        <ChartTip left={left} top={top} width={width}>
          <span className="text-sm font-medium whitespace-nowrap text-ink tabular-nums">
            {amountLabel(series, active)}
          </span>
          {note ? <span className="text-xs text-ink">{note(active)}</span> : null}
          <span className="text-xs text-muted">{dayLabel(series, active)}</span>
        </ChartTip>
      )}
      <p aria-live="polite" className="sr-only">
        {active === null || !announce
          ? ""
          : `${dayLabel(series, active)}: ${amountLabel(series, active)}${note ? `, ${note(active)}` : ""}`}
      </p>
      <ChartTable series={series} label={label} note={note} />
    </>
  );
}

const ChartTable = memo(function ChartTable({
  series,
  label,
  note,
}: Pick<ChartReadoutProps, "series" | "label" | "note">) {
  return (
    // A wrapper, because sr-only on a table doesn't clip it.
    <div className="sr-only">
      <table>
        <caption>{label}</caption>
        <tbody>
          {series.values.map((_, i) => (
            <tr key={series.dates[i]?.toISOString() ?? i}>
              <th scope="row">{dayLabel(series, i)}</th>
              <td>
                {amountLabel(series, i)}
                {note ? `, ${note(i)}` : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
});
