import { cx, Skeleton } from "@forwend/ui-web";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode, Ref } from "react";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { PANEL_TITLE } from "@/shared/constants/panel";

export interface DetailHeaderProps {
  back?: { href: string; label: string };
  title: ReactNode;
  badges?: ReactNode;
  meta?: ReactNode;
  icon?: ReactNode;
  figure?: { label: string; value: ReactNode };
  actions?: ReactNode;
  phoneActions?: ReactNode; // tiles only phones show, first in the row
  titleRef?: Ref<HTMLHeadingElement>;
  flat?: boolean; // phones: the page draws its own top, and only the title stays, for a screen reader
}

const MORE = "More";

export const RECORD_COLUMNS =
  "grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]";

/** The top of every record page. Phones read name and status in one row, the facts, the figure, then the actions as tiles. */
export function DetailHeader({
  back,
  title,
  badges,
  meta,
  icon,
  figure,
  actions,
  phoneActions,
  titleRef,
  flat,
}: DetailHeaderProps) {
  return (
    <header className={cx("flex flex-col gap-4", flat && "phone:sr-only")}>
      {back ? <BackLink href={back.href} label={back.label} /> : null}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4 phone:flex-col phone:flex-nowrap phone:items-stretch phone:gap-y-5">
        <div className="flex min-w-0 items-start gap-3">
          {icon ? (
            <span className="grid size-11 shrink-0 place-items-center rounded-md border border-line bg-surface-2 text-muted phone:hidden [&_svg]:size-[var(--fw-icon-md)]">
              {icon}
            </span>
          ) : null}
          <div className="min-w-0 phone:flex-1">
            <div className="flex flex-wrap items-center gap-2 phone:flex-nowrap phone:items-start phone:justify-between phone:gap-4">
              <h1
                ref={titleRef}
                tabIndex={titleRef ? -1 : undefined}
                className="min-w-0 break-words text-xl font-semibold tracking-tight text-ink outline-none"
              >
                {title}
              </h1>
              {badges ? (
                <span className="contents phone:flex phone:shrink-0 phone:flex-wrap phone:justify-end phone:gap-1.5 phone:pt-0.5">
                  {badges}
                </span>
              ) : null}
            </div>
            {meta ? (
              <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted phone:justify-between">
                {meta}
              </p>
            ) : null}
          </div>
        </div>
        {figure || actions || phoneActions ? (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 phone:flex-col phone:items-stretch phone:gap-y-5">
            {figure ? (
              <p className="flex items-baseline gap-2 phone:flex-col phone:gap-1">
                <span className="text-sm text-muted">{figure.label}</span>
                <span className="text-2xl font-medium tracking-tight text-ink tabular-nums phone:text-4xl phone:tracking-tighter">
                  {figure.value}
                </span>
              </p>
            ) : null}
            {figure && actions ? (
              <span aria-hidden className="hidden h-8 w-px bg-line sm:block" />
            ) : null}
            {actions || phoneActions ? (
              <div
                className={cx(
                  "flex flex-wrap items-center gap-2 fw-tiles phone:grid",
                  !actions && "sm:hidden",
                )}
              >
                {phoneActions}
                {actions}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </header>
  );
}

/** The header while its record loads, each part in place so the page below stays put; the back link works. */
export function DetailHeaderSkeleton({
  back,
  icon,
  badge,
  meta = <LineSkeleton size="w-full" className="w-64 max-w-full" />,
  figure,
  actions,
}: Pick<DetailHeaderProps, "back" | "icon" | "meta" | "actions"> & {
  badge?: boolean;
  figure?: string;
}) {
  return (
    <div className="flex flex-col gap-4">
      {back ? <BackLink href={back.href} label={back.label} /> : null}
      <div aria-hidden>
        <DetailHeader
          icon={icon}
          title={<LineSkeleton className="w-48 max-w-full" />}
          badges={badge ? <Skeleton className="h-6 w-18" /> : undefined}
          meta={meta}
          figure={
            figure
              ? {
                  label: figure,
                  value: (
                    <span className="inline-block w-24 align-top phone:w-44">
                      <LineSkeleton className="w-full" />
                    </span>
                  ),
                }
              : undefined
          }
          actions={actions}
        />
      </div>
    </div>
  );
}

/** A record's details panel while it loads: a row per detail, each as tall as a `DetailRow`. */
export function DetailsPanelSkeleton({ title, rows }: { title: string; rows: number }) {
  return (
    <div className="fw-panel min-w-0">
      <p className={PANEL_TITLE}>{title}</p>
      <div className="divide-y divide-line">
        {Array.from({ length: rows }, (_, i) => i).map((row) => (
          <div
            key={row}
            className="flex min-h-10 items-center justify-between gap-4 px-4 py-2.5 phone:py-2 sm:px-5"
          >
            <LineSkeleton size="text-sm phone:text-row" className="w-20" />
            <LineSkeleton size="text-sm phone:text-row" className={row % 2 ? "w-24" : "w-32"} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** The word under a More tile on phones; its button already has a name. */
export function MoreLabel() {
  return (
    <span aria-hidden className="sm:hidden">
      {MORE}
    </span>
  );
}

/** A 44px target: tablets have no breadcrumb, and phones go back from the top bar. */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="-ml-1 inline-flex h-11 items-center gap-1 self-start rounded-sm px-1 text-sm text-muted hover:text-ink max-sm:hidden lg:hidden"
    >
      <ChevronLeft aria-hidden className="size-[var(--fw-icon-sm)]" />
      {label}
    </Link>
  );
}
