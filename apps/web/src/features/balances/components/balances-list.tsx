"use client";

import { Button, cx, EmptyState, Money, SearchField, Skeleton } from "@forwend/ui-web";
import { ChevronDown, Wallet } from "lucide-react";
import { useState } from "react";
import { BALANCE_FIELDS } from "@/features/balances/constants/balances";
import { BALANCES_COPY } from "@/features/balances/constants/balances-copy";
import { fieldUnits, heldUsdText } from "@/features/balances/lib/balances";
import type { Balances, TokenBalance } from "@/features/balances/types/balances";
import { findPrice, latestUsd, usdCents } from "@/features/prices/lib/prices";
import type { TokenPrice } from "@/features/prices/types/prices";
import { TokenMark } from "@/shared/components/chains/token-mark";
import { LoadError } from "@/shared/components/load-error";
import { NoMatch } from "@/shared/components/no-match";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { chainName, TOKEN_SEARCH_FROM, tokenMatches } from "@/shared/lib/chains";

export interface BalancesListProps {
  balances: Balances | null;
  prices?: readonly TokenPrice[];
  failed: boolean;
  onRetry: () => void;
}

const isEmpty = (t: TokenBalance) =>
  [t.wallet, t.pending, t.held].every((v) => v === null || v === "0");

const PARTS = [
  { label: BALANCES_COPY.movingLabel, field: BALANCE_FIELDS.settling },
  { label: BALANCES_COPY.notFinalLabel, field: BALANCE_FIELDS.notFinal },
  { label: BALANCES_COPY.heldLabel, field: BALANCE_FIELDS.held },
] as const;

const COLUMNS = "md:grid-cols-[minmax(0,1.2fr)_repeat(4,minmax(0,1fr))]";
const ROW = `grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 text-sm sm:px-5 md:min-h-16 md:gap-4 ${COLUMNS}`;
const AMOUNT = "text-ink md:text-base";
// Phones: an asset opens to show the money that is not in the wallet yet.
const OPENS =
  "phone:pointer-events-none phone:relative phone:invisible phone:grid phone:grid-rows-[0fr] phone:transition-[grid-template-rows,visibility] phone:duration-[var(--fw-duration-base)] phone:ease-out phone:group-data-open:visible phone:group-data-open:grid-rows-[1fr]";

export function BalancesList({ balances, prices, failed, onRetry }: BalancesListProps) {
  const [query, setQuery] = useState("");
  const [showEmpty, setShowEmpty] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  if (!balances && failed)
    return <LoadError message={BALANCES_COPY.balancesFailed} onRetry={onRetry} />;
  if (!balances)
    return (
      <div aria-hidden className="fw-panel overflow-hidden">
        <ColumnTitles />
        <ul className="divide-y divide-line">
          {[0, 1].map((i) => (
            <li key={i} className={ROW}>
              <span className="flex items-center gap-3">
                <Skeleton className="size-9 shrink-0 rounded-pill" />
                <span>
                  <LineSkeleton className="w-12" />
                  <LineSkeleton size="text-xs" className="w-20" />
                </span>
              </span>
              <span className="flex flex-col items-end">
                <LineSkeleton size={AMOUNT} className="w-28" />
                <LineSkeleton size="text-xs" className="w-20" />
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  if (balances.tokens.length === 0)
    return <EmptyState icon={Wallet} title={BALANCES_COPY.noTokens} />;
  const found = balances.tokens.filter((t) => tokenMatches(t, query));
  const shown = query || showEmpty ? found : found.filter((t) => !isEmpty(t));
  const hidden = found.length - shown.length;
  const opens = shown.some((t) => PARTS.some(({ field }) => (fieldUnits(t, field) ?? "0") !== "0"));
  return (
    <div className="flex flex-col gap-3">
      {balances.tokens.length > TOKEN_SEARCH_FROM ? (
        <SearchField
          label={BALANCES_COPY.searchTokens}
          placeholder={BALANCES_COPY.searchTokensPlaceholder}
          value={query}
          onValueChange={setQuery}
          className="sm:max-w-sm"
        />
      ) : null}
      <div className="fw-panel overflow-hidden">
        <ColumnTitles />
        <ul className="divide-y divide-line">
          {shown.map((t) => {
            const parts = PARTS.map(({ label, field }) => ({
              label,
              value: fieldUnits(t, field) ?? "0",
            }));
            const key = `${t.chainId}:${t.token}`;
            const more = parts.some((p) => p.value !== "0");
            const expanded = open === key;
            const usd = latestUsd(findPrice(prices ?? [], t.chainId, t.token));
            return (
              <li
                key={key}
                data-open={expanded || undefined}
                className={cx(ROW, "group phone:relative phone:gap-y-0", opens && "phone:pr-11")}
              >
                {more ? (
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-label={BALANCES_COPY.notYet(t.symbol, chainName(t.chainId))}
                    onClick={() => setOpen(expanded ? null : key)}
                    className="absolute inset-0 hidden outline-none active:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus phone:block"
                  >
                    <ChevronDown
                      aria-hidden
                      className="absolute top-5.5 right-4 size-4 text-muted transition-transform duration-[var(--fw-duration-base)] group-data-open:rotate-180"
                    />
                  </button>
                ) : null}
                <TokenMark chainId={t.chainId} symbol={t.symbol} />
                <div className="relative flex flex-col items-end text-right phone:pointer-events-none">
                  <span className="sr-only">{BALANCES_COPY.inWallet}: </span>
                  {t.wallet === null ? (
                    <span className="max-w-44 text-xs text-subtle md:max-w-none">
                      {BALANCES_COPY.unavailable}
                    </span>
                  ) : (
                    <>
                      <Money
                        baseUnits={BigInt(t.wallet)}
                        decimals={t.decimals}
                        token={t.symbol}
                        className={AMOUNT}
                      />
                      {usd ? (
                        <span className="text-xs text-muted tabular-nums">
                          {heldUsdText(
                            BigInt(t.wallet),
                            usdCents(BigInt(t.wallet), t.decimals, usd),
                          )}
                        </span>
                      ) : null}
                    </>
                  )}
                </div>
                <div className={cx("col-span-2 md:contents", more ? OPENS : "hidden")}>
                  <div className="ml-12 flex flex-col gap-1 rounded-md bg-surface-2 px-3 py-2 phone:min-h-0 phone:gap-1.5 phone:overflow-hidden phone:rounded-none phone:bg-transparent phone:p-0 phone:*:first:pt-2 md:contents">
                    {parts.map((p) => (
                      <Part key={p.label} label={p.label} value={p.value} decimals={t.decimals} />
                    ))}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        {shown.length > 0 ? null : query ? (
          <NoMatch compact onClear={() => setQuery("")} clearLabel={BALANCES_COPY.clearSearch} />
        ) : (
          <EmptyState compact icon={Wallet} title={BALANCES_COPY.nothingHeld} />
        )}
        {hidden > 0 ? (
          <div className="border-t border-line px-4 py-2.5 sm:px-5">
            <Button size="sm" variant="ghost" onClick={() => setShowEmpty(true)}>
              {BALANCES_COPY.showEmpty(hidden)}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ColumnTitles() {
  return (
    <div
      aria-hidden
      className={`hidden h-10 items-center gap-4 border-b border-line px-5 text-right text-xs font-medium text-muted md:grid ${COLUMNS}`}
    >
      <span className="text-left">{BALANCES_COPY.asset}</span>
      <span>{BALANCES_COPY.inWallet}</span>
      <span title={BALANCES_COPY.movingHint}>{BALANCES_COPY.movingLabel}</span>
      <span title={BALANCES_COPY.notFinalHint}>{BALANCES_COPY.notFinalLabel}</span>
      <span title={BALANCES_COPY.heldHint}>{BALANCES_COPY.heldLabel}</span>
    </div>
  );
}

function Part({ label, value, decimals }: { label: string; value: string; decimals: number }) {
  if (value === "0") {
    return (
      <span className="hidden text-right text-subtle md:block">
        <span className="sr-only">{label}: </span>—
      </span>
    );
  }
  return (
    <div className="flex items-baseline justify-between gap-4 text-xs phone:text-note md:justify-end md:text-sm">
      <span className="text-muted md:sr-only">{label}</span>
      <Money baseUnits={BigInt(value)} decimals={decimals} className="text-ink md:text-muted" />
    </div>
  );
}
