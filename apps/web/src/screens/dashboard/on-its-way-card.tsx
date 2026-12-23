"use client";

import { Card, PAYMENT_STATUSES, Skeleton } from "@forwend/ui-web";
import {
  ChevronRight,
  CircleDashed,
  Clock,
  type LucideIcon,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { BALANCE_FIELDS } from "@/features/balances/constants/balances";
import { fieldUnits, holds, marketUsd, usdFigure } from "@/features/balances/lib/balances";
import type { BalanceField, Balances } from "@/features/balances/types/balances";
import { PAYMENT_PARAMS } from "@/features/payments/constants/payments";
import { paymentsHref } from "@/features/payments/lib/payments";
import type { TokenPrice } from "@/features/prices/types/prices";
import { BUSINESS_COPY as COPY } from "@/screens/dashboard/constants/business-copy";
import { LoadError } from "@/shared/components/load-error";
import { APP_ROUTES } from "@/shared/config/routes";
import { MONEY_COPY } from "@/shared/constants/money-copy";
import { API_PAYMENT_STATES, API_SETTLEMENT_STATUSES } from "@/shared/constants/payment-state";
import { STATE_STATUS } from "@/shared/lib/payment-state";

// Surest first. Only "settling" matches its Payments list; the others follow ledger bookings.
const PARTS = [
  {
    field: BALANCE_FIELDS.settling,
    icon: Wallet,
    label: COPY.legendMoving,
    href: paymentsHref(PAYMENT_PARAMS.settlementStatus, API_SETTLEMENT_STATUSES.pending),
  },
  {
    field: BALANCE_FIELDS.confirming,
    icon: Clock,
    label: PAYMENT_STATUSES[STATE_STATUS[API_PAYMENT_STATES.confirming]].label,
    href: paymentsHref(PAYMENT_PARAMS.state, API_PAYMENT_STATES.confirming),
  },
  {
    field: BALANCE_FIELDS.partial,
    icon: CircleDashed,
    label: PAYMENT_STATUSES[STATE_STATUS[API_PAYMENT_STATES.partiallyPaid]].label,
    href: paymentsHref(PAYMENT_PARAMS.state, API_PAYMENT_STATES.partiallyPaid),
  },
] as const;

export interface OnItsWayCardProps {
  balances: Balances | null;
  prices: readonly TokenPrice[] | undefined;
  failed: boolean;
  onRetry: () => void;
}

/** What is coming but not in the wallet yet, in USD at market prices, by how sure it is. */
export function OnItsWayCard({ balances, prices, failed, onRetry }: OnItsWayCardProps) {
  // No base units is a real zero, priced or not; otherwise a missing price is unknown, never valued as zero.
  const usd = (field: BalanceField) =>
    !balances
      ? null
      : balances.tokens.every((t) => fieldUnits(t, field) === "0")
        ? 0n
        : marketUsd(balances, field, prices);
  const parts = PARTS.map((part) => ({
    ...part,
    cents: usd(part.field),
    some: !!balances && holds(balances, part.field),
  }));
  const total = parts.every((p) => p.cents !== null)
    ? parts.reduce((n, p) => n + (p.cents ?? 0n), 0n)
    : null;
  const held = usd(BALANCE_FIELDS.held);
  const holding = !!balances && holds(balances, BALANCE_FIELDS.held);
  return (
    <Card id="on-its-way" title={COPY.onItsWay} className="flex flex-col phone:order-2">
      {!balances && failed ? (
        <LoadError message={COPY.waysFailed} onRetry={onRetry} />
      ) : (
        <>
          <p className="flex items-baseline gap-1.5">
            <span className="text-2xl font-medium tracking-tight text-ink tabular-nums">
              {!balances ? (
                <Skeleton className="inline-block h-6 w-36 align-middle" />
              ) : total === null ? (
                "—"
              ) : (
                usdFigure(
                  total,
                  parts.some((p) => p.some),
                )
              )}
            </span>
            <span className="text-sm text-muted">{MONEY_COPY.usd}</span>
          </p>
          <ul className="mt-3 divide-y divide-line">
            {parts.map((p) => (
              <li key={p.field}>
                <Part {...p} loading={!balances} />
              </li>
            ))}
          </ul>
          {held !== null && holding ? (
            <Link
              href={APP_ROUTES.balances}
              className="group mt-auto flex items-center gap-3 border-t border-line pt-3 text-sm outline-none focus-visible:outline-2 focus-visible:outline-focus"
            >
              <ShieldCheck aria-hidden className="size-[var(--fw-icon-sm)] shrink-0 text-muted" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-ink tabular-nums">
                  {COPY.onHold(usdFigure(held, true))}
                </span>
                <span className="block text-xs text-muted">{COPY.heldNote}</span>
              </span>
              <ChevronRight
                aria-hidden
                className="size-[var(--fw-icon-sm)] shrink-0 text-muted group-hover:text-ink"
              />
            </Link>
          ) : null}
        </>
      )}
    </Card>
  );
}

const ROW = "flex items-center gap-2.5 py-2.5 text-sm";
const ICON = "size-[var(--fw-icon-sm)] shrink-0";

function Part({
  icon: Icon,
  label,
  href,
  cents,
  some,
  loading,
}: {
  icon: LucideIcon;
  label: string;
  href: string;
  cents: bigint | null;
  some: boolean;
  loading: boolean;
}) {
  const body = (
    <>
      <Icon aria-hidden className={`${ICON} text-muted`} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {loading ? (
        <Skeleton className="h-4 w-16" />
      ) : (
        <span className="tabular-nums">
          {cents === null ? "—" : usdFigure(cents, some)}
          <span className="sr-only"> {MONEY_COPY.usd}</span>
        </span>
      )}
    </>
  );
  if (loading || !some)
    return (
      <div className={`${ROW} text-muted`}>
        {body}
        <span aria-hidden className={ICON} />
      </div>
    );
  return (
    <Link
      href={href}
      className={`group ${ROW} text-ink outline-none focus-visible:outline-2 focus-visible:outline-focus`}
    >
      {body}
      <ChevronRight aria-hidden className={`${ICON} text-muted group-hover:text-ink`} />
    </Link>
  );
}
