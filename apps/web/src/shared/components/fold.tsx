"use client";

import { cx } from "@forwend/ui-web";
import { ChevronDown } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { LineSkeleton } from "@/shared/components/rows-skeleton";

export interface FoldProps {
  summary: ReactNode;
  summaryClassName?: string;
  className?: string;
  children: ReactNode;
}

/** A phone section that opens: its title at the start, what it holds in short at the end. */
export const PHONE_FOLD = "min-h-12";

export function FoldLine({ title, value }: { title: string; value: string }) {
  return (
    <span className="flex min-w-0 flex-1 items-baseline justify-between gap-4">
      <span className="shrink-0 text-lg font-semibold text-ink">{title}</span>
      <span className="min-w-0 truncate text-base text-muted">{value}</span>
    </span>
  );
}

/** A closed `Fold` of a phone page while it loads. */
export function FoldSkeleton({ title }: { title: string }) {
  return (
    <p
      aria-hidden
      className={`hidden items-center justify-between gap-4 text-lg font-semibold text-ink phone:flex ${PHONE_FOLD}`}
    >
      {title}
      <LineSkeleton size="text-base" className="w-24" />
    </p>
  );
}

/** A line that opens to show more under it: the height moves, so what is below slides instead of jumping. */
export function Fold({ summary, summaryClassName, className, children }: FoldProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div data-open={open || undefined} className={cx("group", className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className={cx(
          "flex w-full items-center gap-3 text-left outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus",
          summaryClassName,
        )}
      >
        {summary}
        <ChevronDown
          aria-hidden
          className="size-[var(--fw-icon-sm)] shrink-0 text-muted transition-transform duration-[var(--fw-duration-sheet)] ease-[var(--fw-ease-out)] group-data-open:rotate-180"
        />
      </button>
      {/* Hidden when closed, so nothing inside takes the keyboard. */}
      <div
        id={id}
        className="invisible grid grid-rows-[0fr] opacity-0 transition-[grid-template-rows,opacity,visibility] duration-[var(--fw-duration-sheet)] ease-[var(--fw-ease-out)] group-data-open:visible group-data-open:grid-rows-[1fr] group-data-open:opacity-100"
      >
        <div className="min-h-0 overflow-hidden">{children}</div>
      </div>
    </div>
  );
}
