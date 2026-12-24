import { buttonClasses } from "@forwend/ui-web";
import { Clock, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { PAYMENT_PARAMS, PAYMENT_VIEWS } from "@/features/payments/constants/payments";
import { RECONCILIATION_COPY } from "@/features/payments/constants/payments-copy";
import {
  ASSET_STATES,
  type AssetState,
  assetState,
  isChecking,
} from "@/features/payments/lib/reconciliation";
import type { ReconciliationAsset } from "@/features/payments/types/payments";
import { APP_ROUTES } from "@/shared/config/routes";
import { chainName } from "@/shared/lib/chains";

const COPY = RECONCILIATION_COPY.summary;
const LIST = new Intl.ListFormat("en", { type: "conjunction" });
const ICON = "mt-0.5 size-[var(--fw-icon-md)] shrink-0";

/** What is in the way of the report, and what it means for the money. Nothing when all is fine. */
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
  if (lines.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {lines.map((line) => (
        <div key={line.title} className="flex items-start gap-3">
          {line.icon}
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-6 gap-y-1">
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
