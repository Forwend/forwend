import { cx } from "@forwend/ui-web";
import { CircleCheck, LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { PaymentAmount } from "@/features/payments/components/payment-amount";
import { SUM_CELLS } from "@/features/payments/constants/payments";
import { PAYMENT_DETAIL_COPY as COPY } from "@/features/payments/constants/payments-copy";
import type { PaymentDetail, PaymentMoney, SumCell } from "@/features/payments/types/payments";
import { AssetStack } from "@/shared/components/chains/asset-stack";
import { chainName } from "@/shared/lib/chains";
import { amountText } from "@/shared/lib/money";

const ROW =
  "border-line py-3 max-lg:mx-4 max-lg:border-t phone:-order-1 phone:mx-0 phone:border-0 phone:py-2 phone:not-first:-mt-4";

export interface PaymentSumProps {
  payment: PaymentDetail;
  money: PaymentMoney;
}

export function PaymentSum({ payment, money }: PaymentSumProps) {
  const { cells, adds, lead, paidWith, settled, moving } = money;
  const headline = cells.find((cell) => cell.id === SUM_CELLS.wallet) ?? cells[0];
  const asked =
    lead && cells[0]?.id === SUM_CELLS.paid && cells[0].units !== BigInt(lead.amount)
      ? COPY.sum.ofRequested(amountText(BigInt(lead.amount), lead))
      : null;
  const notes: Partial<Record<SumCell["id"], ReactNode>> = {
    paid: asked,
    wallet:
      moving && paidWith ? (
        <span className="lg:hidden">{COPY.sum.expectedOnce(chainName(paidWith.chainId))}</span>
      ) : null,
  };
  const dense = cells.length > 3;
  return (
    <section
      aria-label={COPY.amount}
      className="overflow-hidden rounded-lg border border-line bg-surface phone:contents"
    >
      <dl className="flex flex-col phone:contents lg:flex-row">
        {cells.map((cell, i) => {
          const end = cell.id === SUM_CELLS.wallet;
          const top = cell === headline;
          const sign = !adds || i === 0 ? null : end ? "=" : "−";
          return (
            <div
              key={cell.id}
              className={cx(
                "relative flex min-w-0 gap-x-4 gap-y-1.5 lg:flex-1 lg:flex-col lg:border-l lg:border-line lg:px-6 lg:py-5 lg:first:border-l-0",
                top
                  ? "flex-col px-4 py-4 max-lg:order-first phone:-order-5 phone:items-center phone:gap-y-2 phone:p-0 phone:text-center"
                  : cx(ROW, "max-lg:items-baseline max-lg:justify-between"),
                end && "lg:flex-[1.25] lg:bg-surface-2",
              )}
            >
              <dt
                className={cx(
                  "flex items-center gap-1.5 text-sm",
                  top ? "max-lg:font-medium max-lg:text-ink phone:text-base" : "",
                  end ? "lg:font-medium lg:text-ink" : "text-muted",
                )}
              >
                {sign ? (
                  <span className="absolute top-1/2 left-0 z-10 grid size-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-pill border border-line-strong bg-surface text-lg leading-none font-normal text-ink max-lg:hidden">
                    {sign}
                  </span>
                ) : null}
                {end && moving ? (
                  <>
                    <span className="lg:hidden">{COPY.sum.onItsWay}</span>
                    <span className="max-lg:hidden">{COPY.sum.cells.expected}</span>
                  </>
                ) : (
                  <span>{COPY.sum.cells[end && !settled ? "expected" : cell.id]}</span>
                )}
                {end && settled ? (
                  <CircleCheck
                    aria-hidden
                    className="size-[var(--fw-icon-sm)] text-success max-lg:order-first"
                  />
                ) : null}
                {end && moving ? (
                  <LoaderCircle
                    aria-hidden
                    data-motion="essential"
                    className="order-first size-[var(--fw-icon-sm)] animate-[fw-spin_var(--fw-duration-slower)_linear_infinite] text-muted lg:hidden"
                  />
                ) : null}
              </dt>
              <dd
                className={cx(
                  "flex min-w-0 flex-col gap-1 text-ink tabular-nums",
                  top ? "phone:items-center" : "max-lg:items-end",
                )}
              >
                <span
                  className={cx(
                    "font-medium tracking-tight",
                    top
                      ? "max-lg:text-4xl phone:text-5xl phone:tracking-tighter"
                      : "max-lg:text-sm max-lg:tracking-normal",
                    end
                      ? dense
                        ? "lg:text-3xl"
                        : "lg:text-4xl"
                      : dense
                        ? "lg:text-2xl"
                        : "lg:text-3xl",
                  )}
                >
                  {sign === "−" ? <span className="lg:hidden">− </span> : null}
                  <PaymentAmount
                    amount={cell.units.toString()}
                    decimals={cell.decimals}
                    symbol={cell.symbol}
                    className={
                      top
                        ? "phone:[&>:last-child]:text-base phone:[&>:last-child]:tracking-normal"
                        : undefined
                    }
                  />
                </span>
                {notes[cell.id] ? (
                  <span className={cx("text-xs text-subtle", top ? "" : "max-lg:hidden")}>
                    {notes[cell.id]}
                  </span>
                ) : null}
              </dd>
            </div>
          );
        })}
        {paidWith ? null : (
          <div
            className={`flex min-w-0 items-center justify-between gap-x-4 gap-y-1.5 phone:hidden ${ROW} lg:flex-1 lg:flex-col lg:items-start lg:justify-start lg:border-l lg:px-6 lg:py-5`}
          >
            <dt className="text-sm text-muted">{COPY.accepts}</dt>
            <dd className="min-w-0 text-sm text-ink">
              <AssetStack assets={payment.options} label={COPY.options(payment.optionCount)} />
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
