"use client";

import { Tooltip } from "@forwend/ui-web";
import { AGREED_CURRENCIES } from "@/features/invoices/constants/invoices";
import { TRANSACTIONS_COPY as COPY } from "@/features/transactions/constants/transactions-copy";
import type { TransactionRecordsValue } from "@/features/transactions/types/transactions";
import { formatDueDate } from "@/shared/lib/dates";

// A transfer is never worth nothing: a value the API rounded to 0 reads as less than the currency's smallest unit.
function formatRecordsValue(value: TransactionRecordsValue): string {
  const digits = AGREED_CURRENCIES[value.currency as keyof typeof AGREED_CURRENCIES];
  const format = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: value.currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format;
  const amount = Number(value.amount);
  return amount === 0 ? `<${format(10 ** -digits)}` : format(amount);
}

export interface RecordsValueProps {
  value: TransactionRecordsValue;
}

export function RecordsValue({ value }: RecordsValueProps) {
  const rate = COPY.rateOf(formatDueDate(value.rateDate));
  const text = formatRecordsValue(value);
  return (
    <Tooltip content={rate}>
      <button
        type="button"
        aria-label={`${text}, ${rate}`}
        className="relative rounded-sm text-xs whitespace-nowrap text-muted tabular-nums underline decoration-dotted underline-offset-2 outline-none before:absolute focus-visible:outline-2 focus-visible:outline-focus pointer-coarse:before:top-1/2 pointer-coarse:before:left-1/2 pointer-coarse:before:h-11 pointer-coarse:before:w-[max(100%,2.75rem)] pointer-coarse:before:-translate-x-1/2 pointer-coarse:before:-translate-y-1/2"
      >
        {text}
      </button>
    </Tooltip>
  );
}
