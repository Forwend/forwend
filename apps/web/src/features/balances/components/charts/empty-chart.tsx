"use client";

import { type ReactNode, useMemo } from "react";
import { BalanceChart } from "@/features/balances/components/charts/balance-chart";
import { flatSeries } from "@/features/balances/lib/balance-history";

export interface EmptyChartProps {
  days: number;
  children: ReactNode;
}

export function EmptyChart({ days, children }: EmptyChartProps) {
  const series = useMemo(() => flatSeries(days), [days]);
  return (
    <div className="relative h-full">
      <div inert aria-hidden className="h-full opacity-40">
        <BalanceChart series={series} label="" className="h-full" />
      </div>
      <div className="absolute inset-0 flex">{children}</div>
    </div>
  );
}
