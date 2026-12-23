import { formatTokenAmount, Money } from "@forwend/ui-web";
import type { CSSProperties } from "react";
import { TRANSACTION_DIRECTIONS } from "@/features/transactions/constants/transactions";
import type { Transaction } from "@/features/transactions/types/transactions";

export function SignedAmount({ t, className = "" }: { t: Transaction; className?: string }) {
  const incoming = t.direction === TRANSACTION_DIRECTIONS.in;
  const amount = { baseUnits: BigInt(t.amount), decimals: t.decimals };
  return (
    <span
      style={{ "--chars": formatTokenAmount(amount).length + 1 } as CSSProperties}
      className={`whitespace-nowrap ${incoming ? "text-success" : "text-ink"} ${className}`}
    >
      {incoming ? "+" : "−"}
      <Money {...amount} token={t.symbol} nowrap />
    </span>
  );
}
