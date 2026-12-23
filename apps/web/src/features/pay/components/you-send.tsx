import type { ReactNode } from "react";
import { PAY_COPY as COPY } from "@/features/pay/constants/pay-copy";

interface AmountRow {
  term: string;
  value: ReactNode;
  phoneTerm?: string; // shorter, where a phone has no room
}

export interface YouSendProps {
  amount: ReactNode;
  rows: readonly AmountRow[];
  className?: string;
  children?: ReactNode;
}

export function YouSend({ amount, rows, className = "", children }: YouSendProps) {
  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      <div className="flex flex-col gap-1 phone:flex-row phone:items-center phone:justify-between phone:gap-4">
        <span className="text-xs text-muted phone:shrink-0 phone:text-base">
          {COPY.crossChain.youSend}
        </span>
        <span className="text-3xl font-medium tracking-tight break-words text-ink tabular-nums phone:text-right phone:text-2xl">
          {amount}
        </span>
      </div>
      <AmountRows rows={rows} className="border-y border-line py-3 phone:py-0" />
      {children}
    </div>
  );
}

export function AmountRows({
  rows,
  className = "",
}: {
  rows: readonly AmountRow[];
  className?: string;
}) {
  return (
    <dl className={`flex flex-col gap-2 text-sm phone:gap-3 phone:text-base ${className}`}>
      {rows.map((row) => (
        <div key={row.term} className="flex items-baseline justify-between gap-4">
          <dt className="text-muted">
            {row.phoneTerm ? (
              <>
                <span className="phone:hidden">{row.term}</span>
                <span className="hidden phone:inline">{row.phoneTerm}</span>
              </>
            ) : (
              row.term
            )}
          </dt>
          <dd className="text-right text-ink tabular-nums">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
