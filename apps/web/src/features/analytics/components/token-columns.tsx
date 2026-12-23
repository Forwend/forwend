import { Card, Skeleton } from "@forwend/ui-web";
import type { ReactNode } from "react";
import { ANALYTICS_COPY as COPY } from "@/features/analytics/constants/analytics-copy";
import { countText, shareText, volumeText } from "@/features/analytics/lib/analytics";
import type { AnalyticsPart } from "@/features/analytics/types/analytics";

export interface TokenColumn {
  id: string;
  symbol: string;
  network: string;
  icon: ReactNode;
  part: AnalyticsPart;
}

export interface TokenColumnsProps {
  id: string;
  title: string;
  columns: readonly TokenColumn[] | undefined; // undefined while they load
}

const SLOT = "flex min-w-24 flex-1 flex-col items-center text-center";

/** The volume by token and network: one column each, the fullest first, standing on its mark. */
export function TokenColumns({ id, title, columns }: TokenColumnsProps) {
  if (columns?.length === 0) return null;
  const most = Math.max(...(columns ?? []).map((c) => c.part.shareBasisPoints ?? 0), 1);
  return (
    <Card id={id} title={title} className="lg:last:odd:col-span-2">
      <section
        aria-labelledby={id}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: past the card's width, the keyboard scrolls it
        tabIndex={0}
        className="-m-1 overflow-x-auto rounded-sm p-1 outline-none focus-visible:outline-2 focus-visible:outline-focus"
      >
        <ul className="flex gap-3">
          {columns
            ? columns.map(({ id: key, symbol, network, icon, part }) => (
                <li key={key} className={SLOT}>
                  <span className="text-sm font-medium whitespace-nowrap text-ink tabular-nums">
                    {volumeText(part.volumeUsd, part.payments > 0)}
                  </span>
                  <span
                    aria-hidden
                    className="mt-2 flex h-36 w-full max-w-20 items-end overflow-hidden rounded-md bg-surface-2"
                  >
                    <span
                      className="w-full origin-bottom bg-ink motion-safe:animate-[fw-grow_var(--fw-duration-slower)_var(--fw-ease-out)]"
                      // The smallest sale still shows.
                      style={{
                        height: `max(0.375rem, ${((part.shareBasisPoints ?? 0) / most) * 100}%)`,
                      }}
                    />
                  </span>
                  <span className="mt-3">{icon}</span>
                  <span className="mt-2 text-sm font-medium text-ink">{symbol}</span>
                  <span className="w-full truncate text-xs text-muted" title={network}>
                    {network}
                  </span>
                  <span className="mt-0.5 text-xs text-muted tabular-nums">
                    {COPY.paymentCount(part.payments, countText(part.payments))}
                  </span>
                  {part.shareBasisPoints === null ? null : (
                    <span className="text-xs text-muted tabular-nums">
                      {shareText(part.shareBasisPoints, part.payments > 0)}
                    </span>
                  )}
                </li>
              ))
            : [0, 1, 2].map((i) => (
                <li key={i} className={SLOT}>
                  <Skeleton className="h-5 w-20" />
                  <Skeleton className="mt-2 h-36 w-full max-w-20" />
                  <Skeleton className="mt-3 size-9 rounded-pill" />
                  <Skeleton className="mt-2 h-17 w-20" />
                </li>
              ))}
        </ul>
      </section>
    </Card>
  );
}
