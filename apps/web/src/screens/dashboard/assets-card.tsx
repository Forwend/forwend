"use client";

import { buttonClasses, Card, EmptyState, Money, Skeleton } from "@forwend/ui-web";
import { Wallet } from "lucide-react";
import Link from "next/link";
import { BALANCES_COPY } from "@/features/balances/constants/balances-copy";
import { heldUsdText } from "@/features/balances/lib/balances";
import type { Balances } from "@/features/balances/types/balances";
import { findPrice, latestUsd, usdCents } from "@/features/prices/lib/prices";
import type { TokenPrice } from "@/features/prices/types/prices";
import { BUSINESS_COPY as COPY } from "@/screens/dashboard/constants/business-copy";
import { TokenMark } from "@/shared/components/chains/token-mark";
import { LoadError } from "@/shared/components/load-error";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { APP_ROUTES } from "@/shared/config/routes";

export interface AssetsCardProps {
  balances: Balances | null;
  failed: boolean;
  onRetry: () => void;
  prices: readonly TokenPrice[] | undefined;
}

const SHOWN = 5;

function share(part: bigint, whole: bigint): string {
  const percent = Number((part * 100n) / whole);
  return part > 0n && percent === 0 ? "<1%" : `${percent}%`;
}

export function AssetsCard({ balances, failed, onRetry, prices }: AssetsCardProps) {
  const rows = (balances?.tokens ?? []).map((t) => {
    const usd = latestUsd(findPrice(prices ?? [], t.chainId, t.token));
    const cents = t.wallet !== null && usd ? usdCents(BigInt(t.wallet), t.decimals, usd) : null;
    return { t, cents };
  });
  const held = rows
    .filter((r) => r.t.wallet !== null && BigInt(r.t.wallet) > 0n)
    .sort((a, b) => Number((b.cents ?? 0n) - (a.cents ?? 0n)));
  const total = held.reduce((sum, r) => sum + (r.cents ?? 0n), 0n);
  return (
    <Card
      id="assets-title"
      title={COPY.assets}
      action={
        <Link
          href={APP_ROUTES.balances}
          className={`${buttonClasses({ variant: "ghost", size: "sm" })} -mt-1.5 -mr-2`}
        >
          {COPY.viewAll}
        </Link>
      }
      className="flex flex-col phone:order-2"
    >
      <div className="flex min-h-40 flex-1 flex-col">
        {!balances && failed ? (
          <LoadError message={BALANCES_COPY.balancesFailed} onRetry={onRetry} />
        ) : !balances ? (
          <div aria-hidden>
            <ul className="-my-1 divide-y divide-line">
              {[0, 1].map((i) => (
                <li key={i} className="flex items-center justify-between gap-4 py-2.5">
                  <span className="flex items-center gap-3">
                    <Skeleton className="size-9 shrink-0 rounded-pill" />
                    <span>
                      <LineSkeleton size="text-sm" className="w-12" />
                      <LineSkeleton size="text-xs" className="w-20" />
                    </span>
                  </span>
                  <span className="flex flex-col items-end">
                    <LineSkeleton size="text-sm" className="w-20" />
                    <LineSkeleton size="text-xs" className="w-24" />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : rows.length === 0 ? (
          <EmptyState compact icon={Wallet} title={BALANCES_COPY.noTokens} />
        ) : held.length === 0 ? (
          <EmptyState compact icon={Wallet} title={COPY.nothingHeld} />
        ) : (
          <>
            <ul className="-my-1 divide-y divide-line">
              {held.slice(0, SHOWN).map(({ t, cents }) => (
                <li
                  key={`${t.chainId}:${t.token}`}
                  className="flex items-center justify-between gap-4 py-2.5"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <TokenMark chainId={t.chainId} symbol={t.symbol} />
                  </span>
                  <span className="flex flex-col items-end text-sm">
                    {t.wallet === null ? (
                      <span className="text-subtle">—</span>
                    ) : (
                      <Money
                        baseUnits={BigInt(t.wallet)}
                        decimals={t.decimals}
                        className="text-ink"
                      />
                    )}
                    {cents !== null ? (
                      <span className="flex gap-2 text-xs text-muted tabular-nums">
                        <span>{heldUsdText(BigInt(t.wallet ?? 0), cents)}</span>
                        {total > 0n ? (
                          <span className="text-subtle">{share(cents, total)}</span>
                        ) : null}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
            {held.length > SHOWN ? (
              <p className="border-t border-line pt-2.5 text-xs text-muted">
                {COPY.moreAssets(held.length - SHOWN)}
              </p>
            ) : null}
          </>
        )}
      </div>
    </Card>
  );
}
