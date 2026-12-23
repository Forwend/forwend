import { buttonClasses, cx, Skeleton } from "@forwend/ui-web";
import { CircleCheck, Clock, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { PAYMENT_PARAMS, PAYMENT_VIEWS } from "@/features/payments/constants/payments";
import { RECONCILIATION_COPY } from "@/features/payments/constants/payments-copy";
import {
  ASSET_STATES,
  type AssetState,
  assetState,
  isChecking,
  type MoneyFlow,
  totalCents,
} from "@/features/payments/lib/reconciliation";
import type { ReconciliationAsset } from "@/features/payments/types/payments";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { APP_ROUTES } from "@/shared/config/routes";
import { MONEY_COPY } from "@/shared/constants/money-copy";
import { chainName } from "@/shared/lib/chains";
import { shortUsd, usdText } from "@/shared/lib/money";

const COPY = RECONCILIATION_COPY.summary;
const LIST = new Intl.ListFormat("en", { type: "conjunction" });
export const TOTALS = [
  "received",
  "sent",
  "moving",
  "held",
] as const satisfies readonly (keyof MoneyFlow)[];

/** The answer first: whether everything adds up, or what is in the way and what it means for the money. */
export function ReconciliationSummary({ assets }: { assets: readonly ReconciliationAsset[] }) {
  const of = (state: AssetState) => assets.filter((a) => assetState(a) === state);
  const review = of(ASSET_STATES.review).length;
  const delayed = [
    ...new Set(assets.filter((a) => !a.scanCurrent).map((a) => chainName(a.chainId))),
  ];
  const lines: { icon: ReactNode; title: string; text?: string; action?: ReactNode }[] = [];
  const wait = <Clock aria-hidden className={`${ICON} text-muted`} />;
  if (review > 0)
    lines.push({
      icon: <TriangleAlert aria-hidden className={`${ICON} text-warning`} />,
      title: COPY.review(review),
      text: COPY.reviewText,
      action: (
        <Link
          href={`${APP_ROUTES.payments}?${PAYMENT_PARAMS.view}=${PAYMENT_VIEWS.attention}`}
          className={buttonClasses({ variant: "link", size: "sm" })}
        >
          {COPY.openIssues}
        </Link>
      ),
    });
  if (delayed.length > 0)
    lines.push({
      icon: <Clock aria-hidden className={`${ICON} text-warning`} />,
      title: COPY.delayed(LIST.format(delayed), delayed.length > 1),
      text: COPY.delayedText,
    });
  if (assets.some(isChecking))
    lines.push({ icon: wait, title: COPY.checking, text: COPY.checkingText });
  else if (lines.length === 0 && of(ASSET_STATES.confirming).length > 0)
    lines.push({ icon: wait, title: COPY.confirming, text: COPY.confirmingText });
  if (lines.length === 0)
    lines.push({
      icon: <CircleCheck aria-hidden className={`${ICON} text-success`} />,
      title: COPY.clear,
    });
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {lines.map((line) => (
        <div key={line.title} className="flex items-start gap-3">
          {line.icon}
          <div className="flex min-w-0 flex-col items-start">
            <div role="status">
              <p className="text-base font-semibold text-ink">{line.title}</p>
              {line.text ? <p className="max-w-prose text-sm text-muted">{line.text}</p> : null}
            </div>
            {line.action}
          </div>
        </div>
      ))}
    </div>
  );
}

const ICON = "mt-0.5 size-[var(--fw-icon-md)] shrink-0";

export function ReconciliationSummarySkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <span aria-hidden className="flex items-center gap-3">
        <Skeleton className={ICON} />
        <LineSkeleton size="text-base" className="w-48" />
      </span>
      <ReconciliationTotals />
    </div>
  );
}

/** What came in leads; where it is now stays quiet beside it. Each stablecoin counts as $1. No assets while they load. */
export function ReconciliationTotals({ assets }: { assets?: readonly ReconciliationAsset[] }) {
  return (
    <dl
      aria-busy={!assets}
      className="flex flex-col gap-y-2.5 py-2 phone:grid phone:grid-cols-2 phone:gap-2 phone:[&>:last-child]:col-span-2 md:flex-row md:items-end md:gap-x-8"
    >
      {TOTALS.map((part, i) => {
        const cents = assets && totalCents(assets, part);
        const lead = i === 0;
        return (
          <div
            key={part}
            className={cx(
              "flex min-w-0",
              lead
                ? "flex-col gap-1 max-md:pb-1 phone:col-span-2 phone:gap-1 phone:pb-2"
                : "items-baseline justify-between gap-4 border-line max-md:border-t max-md:pt-2.5 md:flex-col md:gap-1 md:border-l md:pl-8 phone:rounded-tile phone:border phone:border-line phone:p-3.5 phone:not-last:flex-col phone:not-last:gap-1",
            )}
          >
            <dt className="text-sm text-muted">{RECONCILIATION_COPY.flow[part]}</dt>
            <dd
              title={cents === undefined ? undefined : usdText(cents)}
              className={cx(
                "font-medium text-ink tabular-nums",
                lead ? "text-3xl phone:text-4xl phone:tracking-tighter" : "text-base",
              )}
            >
              {cents === undefined ? (
                <LineSkeleton className={lead ? "w-44" : "w-20"} />
              ) : (
                <>
                  {shortUsd(cents)}{" "}
                  <span className="text-unit font-normal text-muted phone:text-sm phone:tracking-normal">
                    {MONEY_COPY.usd}
                  </span>
                </>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
