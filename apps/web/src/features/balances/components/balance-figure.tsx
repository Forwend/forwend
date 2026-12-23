"use client";

import { BigAmount, Skeleton } from "@forwend/ui-web";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { EstimateHint } from "@/features/balances/components/estimate-hint";
import { BALANCE_FIELDS } from "@/features/balances/constants/balances";
import { BALANCES_COPY } from "@/features/balances/constants/balances-copy";
import { fieldUnits, holds, marketUsd, usdFigure } from "@/features/balances/lib/balances";
import type { Balances } from "@/features/balances/types/balances";
import type { TokenPrice } from "@/features/prices/types/prices";
import { LoadError } from "@/shared/components/load-error";
import { APP_ROUTES } from "@/shared/config/routes";
import { MONEY_COPY } from "@/shared/constants/money-copy";
import { formatUsd } from "@/shared/lib/money";

export interface BalanceFigureProps {
  balances: Balances | null;
  prices: readonly TokenPrice[] | undefined;
  failed: boolean;
  retrying: boolean;
  onRetry: () => void;
  change?: ReactNode;
  pending?: boolean;
  reading?: bigint | null; // the day a finger reads on the chart, in USD cents, in place of the balance
}

// Never a made-up 0 while loading or after a failed read.
export function BalanceFigure({
  balances,
  prices,
  failed,
  retrying,
  onRetry,
  change,
  pending = true,
  reading = null,
}: BalanceFigureProps) {
  const tokens = balances?.tokens ?? [];
  const total = balances ? marketUsd(balances, BALANCE_FIELDS.wallet, prices) : null;
  const text =
    reading !== null
      ? formatUsd(reading)
      : !balances || total === null
        ? "—"
        : usdFigure(total, holds(balances, BALANCE_FIELDS.wallet));
  const align =
    "items-center text-center sm:items-start sm:text-left phone:items-start phone:text-left";

  if (!balances && failed) {
    return <LoadError message={BALANCES_COPY.balancesFailed} onRetry={onRetry} />;
  }
  if (!balances)
    return (
      <div className={`flex w-full flex-col gap-2 ${align}`}>
        <Skeleton className="h-[clamp(2.5rem,13cqi,4rem)] w-56 max-w-full phone:h-[clamp(2rem,15cqi,3.5rem)]" />
        {change}
      </div>
    );
  if (tokens.length === 0)
    return <p className={`flex ${align} text-muted`}>{BALANCES_COPY.noTokens}</p>;

  return (
    <div className={`flex w-full flex-col gap-2 ${align}`}>
      <p
        className="max-w-full px-7 sm:px-0 phone:px-0"
        style={{ "--chars": text.length + MONEY_COPY.usd.length / 3 } as CSSProperties}
      >
        <span className="relative inline-block">
          <BigAmount
            value={text}
            unit={MONEY_COPY.usd}
            className="text-[length:clamp(2.5rem,min(13cqi,150cqi_/_var(--chars)),4rem)] leading-none phone:text-[length:clamp(2rem,min(15cqi,135cqi_/_var(--chars)),3.5rem)]"
          />
          <span className="absolute bottom-0 left-full ml-1">
            <EstimateHint />
          </span>
        </span>
      </p>
      {change}
      {failed ? (
        <LoadError
          inline
          message={BALANCES_COPY.balancesStale}
          onRetry={onRetry}
          retrying={retrying}
        />
      ) : null}
      {total === null ? (
        <p className="text-sm text-muted">
          {tokens.some((t) => t.wallet === null)
            ? BALANCES_COPY.unavailable
            : BALANCES_COPY.noPrices}
        </p>
      ) : null}
      {pending ? <PendingHeld balances={balances} prices={prices} /> : null}
    </div>
  );
}

/** Money that is not in the wallet yet: links under the figure, or on phones rows under the hero. */
export function PendingHeld({
  balances,
  prices,
  rows,
}: {
  balances: Balances;
  prices: readonly TokenPrice[] | undefined;
  rows?: boolean;
}) {
  const summaries = [
    { field: BALANCE_FIELDS.settling, label: BALANCES_COPY.moving },
    { field: BALANCE_FIELDS.notFinal, label: BALANCES_COPY.notFinal },
    { field: BALANCE_FIELDS.held, label: BALANCES_COPY.held },
  ];
  return (
    <div
      className={
        rows
          ? "hidden flex-col empty:hidden phone:not-empty:flex"
          : "flex max-w-full flex-wrap justify-center gap-x-3 gap-y-1 empty:hidden phone:hidden lg:justify-start"
      }
    >
      {summaries.map(({ field, label }) => {
        if (!balances.tokens.some((t) => BigInt(fieldUnits(t, field) ?? "0") > 0n)) return null;
        const total = marketUsd(balances, field, prices);
        if (total === null) return null;
        if (rows)
          return (
            <Link
              key={field}
              href={APP_ROUTES.balances}
              className="flex min-h-12 items-center justify-between gap-4 px-4 text-row text-muted outline-none active:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
            >
              <span>{`${label.charAt(0).toUpperCase()}${label.slice(1)}`}</span>
              <span className="font-semibold text-ink tabular-nums">
                {usdFigure(total, true)} {MONEY_COPY.usd}
              </span>
            </Link>
          );
        return (
          <Link
            key={field}
            href={APP_ROUTES.balances}
            className="inline-flex min-h-11 items-center gap-1 rounded-sm text-sm text-muted underline decoration-line underline-offset-4 outline-none hover:text-ink focus-visible:outline-2 focus-visible:outline-focus"
          >
            <span>
              <span className="font-medium tabular-nums text-ink">
                {usdFigure(total, true)} {MONEY_COPY.usd}
              </span>{" "}
              {label}
            </span>
          </Link>
        );
      })}
    </div>
  );
}
