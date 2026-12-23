"use client";

import { Card, Skeleton } from "@forwend/ui-web";
import { Fragment, type KeyboardEvent, type PointerEvent, useState } from "react";
import { ANALYTICS_COPY as COPY } from "@/features/analytics/constants/analytics-copy";
import { countText, hourLabel, slotLabel, weekdayLabel } from "@/features/analytics/lib/analytics";
import type { AnalyticsSlot } from "@/features/analytics/types/analytics";

const DAYS = [1, 2, 3, 4, 5, 6, 7] as const;
const HOURS = Array.from({ length: 12 }, (_, i) => i * 2);
const STEPS = 4; // shades above "none": more could not be told apart
const MOVES: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
};

export interface BusyGridProps {
  id: string;
  title: string;
  slots: readonly AnalyticsSlot[] | undefined; // busiest first; undefined while they load
}

/** When customers pay: a square for every two hours of the week, darker with more payments. */
export function BusyGrid({ id, title, slots }: BusyGridProps) {
  const [active, setActive] = useState<{ weekday: number; hour: number } | null>(null);
  const [announce, setAnnounce] = useState(false); // only keyboard moves are read aloud
  if (slots?.length === 0) return null;
  const busiest = slots?.[0];
  const paymentsAt = (weekday: number, hour: number) =>
    slots?.find((s) => s.weekday === weekday && s.hour === hour)?.payments ?? 0;
  const shown = active ?? busiest;
  const payments = shown ? paymentsAt(shown.weekday, shown.hour) : 0;

  const onPointer = (event: PointerEvent<HTMLDivElement>) => {
    const { weekday, hour } = (event.target as HTMLElement).dataset;
    if (!weekday || !hour) return;
    setActive({ weekday: Number(weekday), hour: Number(hour) });
    setAnnounce(false);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const move = MOVES[event.key];
    if (!move || !shown) return;
    event.preventDefault();
    setAnnounce(true);
    setActive({
      weekday: Math.min(7, Math.max(1, shown.weekday + move[0])),
      hour: Math.min(22, Math.max(0, shown.hour + move[1] * 2)),
    });
  };

  return (
    <Card id={id} title={title} className="lg:last:odd:col-span-2">
      {shown ? (
        <p className="mb-4 flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="font-medium text-ink">{slotLabel(shown.weekday, shown.hour)}</span>
          <span className="text-muted tabular-nums">
            {COPY.paymentCount(payments, countText(payments))}
            {active ? null : COPY.busiest}
          </span>
        </p>
      ) : (
        <Skeleton className="mb-4 h-5 w-56 max-w-full" />
      )}
      {slots ? (
        <div
          role="img"
          aria-label={`${COPY.busyLabel} ${COPY.busyKeys}`}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the arrow keys move the readout across the squares
          tabIndex={0}
          onPointerDown={(event) => {
            // A finger holds the square it first touched; let go, so a drag reaches the others.
            (event.target as HTMLElement).releasePointerCapture(event.pointerId);
            onPointer(event);
          }}
          onPointerMove={onPointer}
          onPointerLeave={(event) => {
            if (event.pointerType === "mouse") setActive(null);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => setActive(null)}
          className="grid touch-pan-y grid-cols-[auto_repeat(12,minmax(0,1fr))] gap-1 rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
        >
          {DAYS.map((weekday) => (
            <Fragment key={weekday}>
              <span className="pr-2 text-xs leading-7 text-muted">{weekdayLabel(weekday)}</span>
              {HOURS.map((hour) => {
                const step = Math.ceil(
                  (paymentsAt(weekday, hour) / (busiest?.payments ?? 1)) * STEPS,
                );
                const on = active?.weekday === weekday && active.hour === hour;
                return (
                  <span
                    key={hour}
                    data-weekday={weekday}
                    data-hour={hour}
                    className={`h-7 rounded-sm ${on ? "outline-2 outline-ink" : ""}`}
                    style={{
                      background: `color-mix(in oklab, var(--fw-accent) ${(step / STEPS) * 100}%, var(--fw-surface-2))`,
                    }}
                  />
                );
              })}
            </Fragment>
          ))}
          <span />
          {HOURS.map((hour) => (
            <span key={hour} className="mt-1 text-2xs whitespace-nowrap text-muted tabular-nums">
              {hour % 6 === 0 ? hourLabel(hour) : null}
            </span>
          ))}
        </div>
      ) : (
        <Skeleton className="h-60" />
      )}
      <p aria-live="polite" className="sr-only">
        {active && announce
          ? `${slotLabel(active.weekday, active.hour)}: ${COPY.paymentCount(payments, countText(payments))}`
          : ""}
      </p>
      {slots ? (
        <ul className="sr-only">
          {slots.map((s) => (
            <li key={`${s.weekday}:${s.hour}`}>
              {`${slotLabel(s.weekday, s.hour)}: ${COPY.paymentCount(s.payments, countText(s.payments))}`}
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
