"use client";

import { Card, Skeleton } from "@forwend/ui-web";
import { useState } from "react";
import { ANALYTICS_COPY as COPY } from "@/features/analytics/constants/analytics-copy";
import { countText, shareText, volumeText } from "@/features/analytics/lib/analytics";
import type { AnalyticsPart } from "@/features/analytics/types/analytics";

const RADIUS = 60;
const RING = 34;
const TURN = 100; // the circle's length in its own units, so a share is a length
const GAP = 1;
const LEAST = 1.5; // the smallest share still shows

export interface DonutRow {
  id: string;
  label: string;
  color: string;
  part: AnalyticsPart;
}

export interface SourceDonutProps {
  id: string;
  title: string;
  rows: readonly DonutRow[] | undefined; // undefined while they load
  payments: number; // of all the kinds together
}

/** How the volume splits between a few fixed kinds: a ring, and beside it every kind with its figures. */
export function SourceDonut({ id, title, rows, payments }: SourceDonutProps) {
  const [active, setActive] = useState<string | null>(null);
  if (rows?.length === 0) return null;
  // Geometry only: a sliver takes its least length from the whole, so the ring always closes.
  const lengths = rows?.map((r) => Math.max((r.part.shareBasisPoints ?? 0) / 100, LEAST)) ?? [];
  const whole = lengths.reduce((a, b) => a + b, 0);
  const slices = rows?.map((row, i) => ({
    row,
    length: ((lengths[i] ?? 0) / whole) * TURN,
    start: (lengths.slice(0, i).reduce((a, b) => a + b, 0) / whole) * TURN,
  }));
  const known = rows?.some((r) => r.part.shareBasisPoints) ?? true; // no shares without a price or a cent
  const chosen = rows?.find((r) => r.id === active);
  return (
    <Card id={id} title={title} className="lg:last:odd:col-span-2">
      <div className="@container">
        <div className="flex flex-col items-center gap-6 @md:flex-row @md:gap-8">
          {known ? (
            <div className="relative size-44 shrink-0">
              {slices ? (
                <>
                  <svg
                    viewBox="0 0 160 160"
                    aria-hidden
                    className="size-full -rotate-90 motion-safe:animate-[fw-fade-in_var(--fw-duration-slow)_var(--fw-ease-out)]"
                  >
                    {slices.map(({ row, length, start }) => (
                      <circle
                        key={row.id}
                        cx="80"
                        cy="80"
                        r={RADIUS}
                        fill="none"
                        pathLength={TURN}
                        stroke={row.color}
                        strokeWidth={RING}
                        strokeDasharray={
                          slices.length === 1 ? undefined : `${length - GAP} ${TURN - length + GAP}`
                        }
                        strokeDashoffset={-start}
                        opacity={chosen && chosen.id !== row.id ? 0.25 : 1}
                        onPointerEnter={() => setActive(row.id)}
                        onPointerLeave={() => setActive(null)}
                        className="transition-opacity duration-[var(--fw-duration-fast)]"
                      />
                    ))}
                  </svg>
                  <p
                    aria-hidden
                    className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"
                  >
                    <span className="text-lg font-medium text-ink tabular-nums">
                      {chosen
                        ? shareText(chosen.part.shareBasisPoints ?? 0, chosen.part.payments > 0)
                        : countText(payments)}
                    </span>
                    <span className="text-xs text-muted">
                      {chosen ? COPY.ofVolume : COPY.paymentWord(payments)}
                    </span>
                  </p>
                </>
              ) : (
                <Skeleton className="size-full rounded-pill" />
              )}
            </div>
          ) : null}
          <ul className="flex w-full min-w-0 flex-1 flex-col gap-1">
            {rows
              ? rows.map((row) => (
                  <li
                    key={row.id}
                    onPointerEnter={() => setActive(row.id)}
                    onPointerLeave={() => setActive(null)}
                    className={`-mx-2 flex items-center gap-3 rounded-md px-2 py-2 transition-colors duration-[var(--fw-duration-fast)] ${chosen?.id === row.id ? "bg-surface-2" : ""}`}
                  >
                    <span
                      aria-hidden
                      className="size-3 shrink-0 rounded-sm"
                      style={{ background: row.color }}
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium text-ink">{row.label}</span>
                      <span className="text-xs text-muted tabular-nums">
                        {COPY.paymentCount(row.part.payments, countText(row.part.payments))}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end tabular-nums">
                      <span className="text-sm font-medium text-ink">
                        {volumeText(row.part.volumeUsd, row.part.payments > 0)}
                      </span>
                      {row.part.shareBasisPoints === null ? null : (
                        <span className="text-xs text-muted">
                          {shareText(row.part.shareBasisPoints, row.part.payments > 0)}
                        </span>
                      )}
                    </span>
                  </li>
                ))
              : [0, 1, 2].map((i) => (
                  <li key={i} className="py-2">
                    <Skeleton className="h-9" />
                  </li>
                ))}
          </ul>
        </div>
      </div>
    </Card>
  );
}
