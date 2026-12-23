import { cx } from "@forwend/ui-web";
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { PAYMENT_STEPS } from "@/features/jobs/constants/jobs";
import { paymentStep } from "@/features/jobs/lib/jobs";
import type { JobPayment, PaymentStep as Step } from "@/features/jobs/types/jobs";
import { LineSkeleton } from "@/shared/components/rows-skeleton";

const MARK: Record<Step, string> = {
  [PAYMENT_STEPS.paid]: "border-ink bg-ink text-surface",
  [PAYMENT_STEPS.invoiced]: "border-accent text-ink",
  [PAYMENT_STEPS.change]: "border-dashed border-line-strong text-muted",
  [PAYMENT_STEPS.upcoming]: "border-line-strong text-muted",
};

export interface PaymentStepProps {
  payment: JobPayment;
  first: boolean;
  last: boolean;
  children: ReactNode;
  amount: ReactNode;
}

const ROW = "grid grid-cols-[1.5rem_minmax(0,1fr)_auto] gap-x-3 px-4 sm:px-5";
const MARKER = "grid size-6 shrink-0 place-items-center rounded-pill border-2";
const body = (last: boolean) =>
  cx("flex min-w-0 flex-col items-start gap-1 pt-3", last ? "pb-4 phone:pb-0" : "pb-5 phone:pb-4");

function Rail({ payment, first, last }: Pick<PaymentStepProps, "payment" | "first" | "last">) {
  const step = paymentStep(payment);
  return (
    <span aria-hidden className="flex flex-col items-center">
      <span className={cx("h-3 w-px", first ? "bg-transparent" : "bg-line-strong")} />
      <span className={cx(MARKER, "text-xs font-medium tabular-nums", MARK[step])}>
        {step === PAYMENT_STEPS.paid ? (
          <Check className="size-3.5" strokeWidth={3} />
        ) : (
          payment.position
        )}
      </span>
      <span className={cx("w-px flex-1", last ? "bg-transparent" : "bg-line-strong")} />
    </span>
  );
}

export interface PhoneStepProps extends Omit<PaymentStepProps, "children"> {
  term: ReactNode; // when it is billed, or its invoice
  end: ReactNode; // its days to pay, or its status
  children?: ReactNode;
}

/** A payment on a phone, in two lines that use both ends: what and how much, then its bill and its state. */
export function PhoneStep({ payment, first, last, amount, term, end, children }: PhoneStepProps) {
  return (
    <li className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3">
      <Rail payment={payment} first={first} last={last} />
      <div className={cx("flex min-w-0 flex-col items-stretch gap-1 pt-3", !last && "pb-4")}>
        <p className="flex items-baseline justify-between gap-4 font-medium text-ink">
          <span className="min-w-0 break-words">{payment.title}</span>
          <span className="shrink-0 tabular-nums">{amount}</span>
        </p>
        <div className="flex min-h-6 items-center justify-between gap-4 text-sm text-muted">
          <span className="min-w-0">{term}</span>
          <span className="flex shrink-0 items-center">{end}</span>
        </div>
        {children}
      </div>
    </li>
  );
}

export function PaymentStep({ payment, first, last, children, amount }: PaymentStepProps) {
  return (
    <li className={ROW}>
      <Rail payment={payment} first={first} last={last} />
      <div className={body(last)}>{children}</div>
      <p className="pt-3 text-right font-medium tabular-nums text-ink">{amount}</p>
    </li>
  );
}

/** Payment steps while the job loads: a title, its terms and its invoice line. */
export function PaymentStepsSkeleton({ count }: { count: number }) {
  return Array.from({ length: count }, (_, i) => {
    const last = i === count - 1;
    return (
      // biome-ignore lint/suspicious/noArrayIndexKey: placeholder steps have nothing else to tell them apart
      <li key={i} aria-hidden className={ROW}>
        <span className="flex flex-col items-center">
          <span className={cx("h-3 w-px", i === 0 ? "bg-transparent" : "bg-line-strong")} />
          <span className={cx(MARKER, MARK[PAYMENT_STEPS.upcoming])} />
          <span className={cx("w-px flex-1", last ? "bg-transparent" : "bg-line-strong")} />
        </span>
        <div className={body(last)}>
          <LineSkeleton size="w-full" className="w-40 max-w-full" />
          <LineSkeleton
            size="w-full text-sm phone:py-1.25"
            className="w-56 max-w-full phone:w-28"
          />
          <LineSkeleton size="text-sm phone:hidden" className="w-20" />
        </div>
        <span className="flex flex-col items-end gap-1 pt-3">
          <LineSkeleton className="w-20" />
          <LineSkeleton size="py-1.25 text-sm sm:hidden" className="w-20" />
        </span>
      </li>
    );
  });
}
