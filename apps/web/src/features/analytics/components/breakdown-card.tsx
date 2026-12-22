"use client";

import { Button, Card, Skeleton } from "@forwend/ui-web";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { BREAKDOWN_ROWS } from "@/features/analytics/constants/analytics";
import { ANALYTICS_COPY as COPY } from "@/features/analytics/constants/analytics-copy";
import { countText, shareText, volumeText } from "@/features/analytics/lib/analytics";
import type { AnalyticsPart } from "@/features/analytics/types/analytics";

export interface BreakdownRow {
  id: string;
  label: string;
  icon: ReactNode;
  part: AnalyticsPart;
  /** Where the row leads: a page, or an action when opening it changes the open profile. */
  open?: string | (() => void);
}

export interface BreakdownCardProps {
  id: string;
  title: string;
  rows: readonly BreakdownRow[] | undefined; // undefined while they load
}

const ROW = "-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-2.5 text-left";
const OPENS =
  "cursor-pointer outline-none hover:bg-surface-2 active:bg-surface-2 focus-visible:outline-2 focus-visible:outline-focus";

/** The volume split one way, largest first. Nothing shows when the period has no such payments. */
export function BreakdownCard({ id, title, rows }: BreakdownCardProps) {
  const [all, setAll] = useState(false);
  if (rows?.length === 0) return null;
  const more = rows !== undefined && rows.length > BREAKDOWN_ROWS;
  return (
    <Card id={id} title={title} className="lg:last:odd:col-span-2">
      <ul className="@container -my-1 flex flex-col">
        {rows
          ? (all ? rows : rows.slice(0, BREAKDOWN_ROWS)).map((row) => (
              <li key={row.id}>
                <Row {...row} />
              </li>
            ))
          : [0, 1, 2].map((i) => (
              <li key={i} className={ROW}>
                <Skeleton className="size-9 shrink-0" />
                <Skeleton className="h-13 flex-1" />
              </li>
            ))}
      </ul>
      {more ? (
        <Button
          variant="secondary"
          size="sm"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="mt-3"
        >
          {all ? COPY.showLess : COPY.showAll(rows.length)}
        </Button>
      ) : null}
    </Card>
  );
}

function Row({ label, icon, part, open }: BreakdownRow) {
  const some = part.payments > 0;
  const share = part.shareBasisPoints;
  const body = (
    <>
      <span className="shrink-0 @max-3xs:hidden">{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="flex items-baseline justify-between gap-3 text-sm font-medium text-ink">
          <span className="truncate" title={label}>
            {label}
          </span>
          <span className="shrink-0 tabular-nums">{volumeText(part.volumeUsd, some)}</span>
        </span>
        <span aria-hidden className="block h-1 overflow-hidden rounded-pill bg-surface-2">
          <span
            className="block h-full rounded-pill bg-ink"
            style={{ width: `${(share ?? 0) / 100}%` }}
          />
        </span>
        <span className="flex justify-between gap-3 text-xs text-muted tabular-nums">
          <span>{COPY.paymentCount(part.payments, countText(part.payments))}</span>
          {share === null ? null : <span>{shareText(share, some)}</span>}
        </span>
      </span>
      {open ? <ChevronRight aria-hidden className="size-4 shrink-0 text-muted" /> : null}
    </>
  );
  if (typeof open === "string") {
    return (
      <Link href={open} className={`${ROW} ${OPENS}`}>
        {body}
      </Link>
    );
  }
  return open ? (
    <button type="button" onClick={open} className={`${ROW} ${OPENS}`}>
      {body}
    </button>
  ) : (
    <div className={ROW}>{body}</div>
  );
}
