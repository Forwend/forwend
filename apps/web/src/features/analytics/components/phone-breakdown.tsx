"use client";

import { Button, SegmentedControl, Skeleton } from "@forwend/ui-web";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { BREAKDOWN_ROWS } from "@/features/analytics/constants/analytics";
import { ANALYTICS_COPY as COPY } from "@/features/analytics/constants/analytics-copy";
import { countText, shareText, volumeText } from "@/features/analytics/lib/analytics";
import type { AnalyticsPart } from "@/features/analytics/types/analytics";
import { LineSkeleton } from "@/shared/components/rows-skeleton";

export interface PhoneBreakdownRow {
  id: string;
  label: string;
  icon?: ReactNode;
  part: AnalyticsPart;
  open?: string | (() => void);
}

export interface PhoneBreakdownProps {
  /** One list each, the first shown first; an empty one is left out. Undefined while they load. */
  lists:
    | readonly { value: string; label: string; rows: readonly PhoneBreakdownRow[] }[]
    | undefined;
}

const ROW = "flex min-h-16 w-full items-center gap-3 text-left";

/** Phones: where the volume came from, one list at a time instead of a card for each. */
export function PhoneBreakdown({ lists }: PhoneBreakdownProps) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  if (!lists)
    return (
      <div aria-hidden className="flex flex-col gap-2">
        <Skeleton className="h-11 w-full" />
        <ul className="flex flex-col">
          {[0, 1, 2].map((i) => (
            <li key={i} className={`${ROW} justify-between`}>
              <span>
                <LineSkeleton size="text-row" className="w-28" />
                <LineSkeleton size="text-note" className="w-20" />
              </span>
              <span className="flex flex-col items-end">
                <LineSkeleton size="text-row" className="w-24" />
                <LineSkeleton size="text-note" className="w-8" />
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  const filled = lists.filter((l) => l.rows.length > 0);
  const list = filled.find((l) => l.value === chosen) ?? filled[0];
  if (!list) return null;
  return (
    <section aria-label={COPY.from} className="flex flex-col gap-2">
      {filled.length > 1 ? (
        <SegmentedControl
          label={COPY.from}
          options={filled}
          value={list.value}
          onValueChange={(next) => {
            setChosen(next);
            setAll(false);
          }}
          className="w-full"
        />
      ) : null}
      <ul className="flex flex-col">
        {(all ? list.rows : list.rows.slice(0, BREAKDOWN_ROWS)).map((row) => (
          <li key={row.id}>
            <Row {...row} />
          </li>
        ))}
      </ul>
      {list.rows.length > BREAKDOWN_ROWS ? (
        <Button variant="secondary" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? COPY.showLess : COPY.showAll(list.rows.length)}
        </Button>
      ) : null}
    </section>
  );
}

function Row({ label, icon, part, open }: PhoneBreakdownRow) {
  const some = part.payments > 0;
  const body = (
    <>
      {icon}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-row font-medium text-ink">{label}</span>
        <span className="text-note text-muted tabular-nums">
          {COPY.paymentCount(part.payments, countText(part.payments))}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end tabular-nums">
        <span className="text-row font-medium text-ink">{volumeText(part.volumeUsd, some)}</span>
        {part.shareBasisPoints === null ? null : (
          <span className="text-note text-muted">{shareText(part.shareBasisPoints, some)}</span>
        )}
      </span>
    </>
  );
  const opens = `${ROW} rounded-md outline-none focus-visible:outline-2 focus-visible:outline-focus active:opacity-60`;
  if (typeof open === "string")
    return (
      <Link href={open} className={opens}>
        {body}
      </Link>
    );
  return open ? (
    <button type="button" onClick={open} className={opens}>
      {body}
    </button>
  ) : (
    <div className={ROW}>{body}</div>
  );
}
