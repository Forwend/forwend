import { Money } from "@forwend/ui-web";
import { exactAmount, shortDigits } from "@/shared/lib/money";
export interface PaymentAmountProps {
  amount: string;
  decimals: number;
  symbol: string;
  nowrap?: boolean;
  className?: string;
}
export function PaymentAmount({ amount, decimals, symbol, nowrap, className }: PaymentAmountProps) {
  const units = BigInt(amount);
  const size = units < 0n ? -units : units;
  return (
    <Money
      baseUnits={units}
      decimals={decimals}
      fractionDigits={shortDigits(size, decimals)}
      title={`${exactAmount(units, decimals)} ${symbol}`}
      token={symbol}
      nowrap={nowrap}
      className={className}
    />
  );
}
