import { Skeleton } from "@forwend/ui-web";
import type { ReactNode } from "react";

/** Rows before a list knows how many it has. */
export const SKELETON_ROWS = 5;

export interface RowsSkeletonProps {
  count: number;
  children: ReactNode;
}

/** An overview card's rows while they load. */
export function RowsSkeleton({ count, children }: RowsSkeletonProps) {
  return (
    <ul
      aria-hidden
      className="-mx-4 divide-y divide-line border-t border-line phone:border-0 sm:-mx-5"
    >
      {Array.from({ length: count }, (_, i) => (
        <li
          // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have nothing else to tell them apart
          key={i}
          className="flex min-h-14 items-center gap-3 px-4 py-2.5 phone:min-h-15 sm:px-5"
        >
          {children}
        </li>
      ))}
    </ul>
  );
}

/** A placeholder for one line of text: as tall as that line in the given text size. */
export function LineSkeleton({ size = "", className }: { size?: string; className: string }) {
  return (
    // Padding, not margins: a margin would collapse through the wrapper and shorten the line.
    <span className={`block py-[0.15lh] ${size}`}>
      <Skeleton className={`h-[0.7lh] ${className}`} />
    </span>
  );
}

/** The rows a sheet offers to pick from while they load. */
export function ChoicesSkeleton({ icon }: { icon: string }) {
  return [0, 1, 2].map((i) => (
    <li
      key={i}
      aria-hidden
      className="flex min-h-14 items-center gap-3 px-2 phone:min-h-16 phone:gap-3.5"
    >
      <Skeleton className={`shrink-0 rounded-pill ${icon}`} />
      <LineSkeleton size="text-sm phone:text-base" className="w-32" />
    </li>
  ));
}
