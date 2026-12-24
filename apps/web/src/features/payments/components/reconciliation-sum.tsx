import { cx, Skeleton } from "@forwend/ui-web";
import { CircleCheck } from "lucide-react";
import type { ReactNode } from "react";
import { SumSign } from "@/features/payments/components/sum-sign";
import { RECONCILIATION_COPY as COPY } from "@/features/payments/constants/payments-copy";
import { type MoneyFlow, SUM_PARTS } from "@/features/payments/lib/reconciliation";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { PHONE_FIGURE, PHONE_FIGURE_SKELETON } from "@/shared/constants/phone-figure";

const MAX_CELLS = 5; // more don't fit beside each other
const ALWAYS: readonly (keyof MoneyFlow)[] = ["received", "sent"];
const LOADING: readonly (keyof MoneyFlow)[] = ["received", "fees", "sent"];

// A line of label and amount; from `xl` a cell beside the others.
const LINE = "items-baseline justify-between";
const HERO_LINE = "mx-4 border-t border-line py-3 sm:mx-5 phone:mx-0 phone:border-0 phone:py-2";
const TOTAL_LINE = "mt-1 border-t border-line-strong pt-3 pb-2";
const LEAD =
  "order-first flex-col px-4 py-4 sm:px-5 phone:items-center phone:gap-y-2 phone:px-0 phone:pt-2 phone:pb-4 phone:text-center";
const CELL =
  "xl:order-none xl:m-0 xl:flex-1 xl:flex-col xl:items-start xl:justify-start xl:border-t-0 xl:border-l xl:border-line xl:px-6 xl:py-5 xl:first:border-l-0";

export interface ReconciliationSumProps {
  flow?: MoneyFlow; // none while it loads
  amount?: (units: bigint, className?: string) => ReactNode;
  hero?: boolean; // narrow, the last figure leads
  settled?: boolean;
}

/** The period as one sum: what came in, less what is not in the wallet, is what was sent there. */
export function ReconciliationSum({ flow, amount, hero, settled }: ReconciliationSumProps) {
  const parts = flow
    ? SUM_PARTS.filter((part) => ALWAYS.includes(part) || flow[part] !== 0n)
    : LOADING;
  const wide = parts.length <= MAX_CELLS;
  const dense = parts.length > 3;
  return (
    <dl
      aria-busy={!flow}
      className={cx("flex flex-col", !hero && "px-4 py-2 sm:px-5", wide && "xl:flex-row xl:p-0")}
    >
      {parts.map((part, i) => {
        const end = part === "sent";
        const lead = end && hero;
        const sign = i === 0 ? null : end ? "=" : part === "received" ? "+" : "−";
        return (
          <div
            key={part}
            className={cx(
              "relative flex min-w-0 gap-x-4 gap-y-1.5",
              lead ? LEAD : cx(LINE, hero ? HERO_LINE : end ? TOTAL_LINE : "py-2"),
              wide && CELL,
              wide && end && "xl:flex-[1.25] xl:bg-surface-2",
            )}
          >
            <dt
              className={cx(
                "flex items-center gap-1.5 text-sm",
                end ? "font-medium text-ink" : "text-muted",
                lead && "phone:text-base",
              )}
            >
              {sign && wide ? <SumSign sign={sign} className="max-xl:hidden" /> : null}
              <span>{COPY.flow[part]}</span>
              {end && settled ? (
                <>
                  <CircleCheck aria-hidden className="size-[var(--fw-icon-sm)] text-success" />
                  <span className="sr-only">{COPY.states.clear}</span>
                </>
              ) : null}
            </dt>
            <dd
              className={cx(
                "min-w-0 font-medium text-ink tabular-nums",
                lead
                  ? "text-4xl tracking-tight phone:tracking-tighter"
                  : "flex gap-1 text-sm phone:text-base",
                wide &&
                  (hero
                    ? lead
                      ? dense
                        ? "xl:text-2xl"
                        : "xl:text-3xl"
                      : cx("xl:tracking-tight", dense ? "xl:text-xl" : "xl:text-2xl")
                    : "xl:text-lg"),
              )}
            >
              {flow && amount ? (
                <>
                  {sign === "−" ? <span className={wide ? "xl:hidden" : undefined}>− </span> : null}
                  {amount(flow[part], lead ? PHONE_FIGURE : undefined)}
                </>
              ) : lead ? (
                <Skeleton className={`h-10 w-44 xl:h-9 ${PHONE_FIGURE_SKELETON}`} />
              ) : (
                <LineSkeleton className="w-24" />
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
