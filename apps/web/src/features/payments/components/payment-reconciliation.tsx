"use client";

import {
  Button,
  cx,
  type DateRange,
  EmptyState,
  Money,
  SearchField,
  SegmentedControl,
} from "@forwend/ui-web";
import { Scale } from "lucide-react";
import { useState } from "react";
import { useGetPaymentReconciliationQuery } from "@/features/payments/api/payments-api";
import { ReconciliationSum } from "@/features/payments/components/reconciliation-sum";
import { ReconciliationSummary } from "@/features/payments/components/reconciliation-summary";
import {
  AssetNotes,
  AssetSum,
  ReconciliationSkeleton,
  ReconciliationTable,
} from "@/features/payments/components/reconciliation-table";
import { RECONCILIATION_COPY as COPY } from "@/features/payments/constants/payments-copy";
import { ASSET_STATES, assetState, isQuiet, usdFlow } from "@/features/payments/lib/reconciliation";
import type { PaymentFilters, ReconciliationAsset } from "@/features/payments/types/payments";
import { TokenMark } from "@/shared/components/chains/token-mark";
import { LoadError } from "@/shared/components/load-error";
import { NoMatch } from "@/shared/components/no-match";
import { SLOW_LIVE_QUERY } from "@/shared/config/refresh";
import { USD_DECIMALS } from "@/shared/constants/money";
import { MONEY_COPY } from "@/shared/constants/money-copy";
import { tokenMatches } from "@/shared/lib/chains";
import { foldText } from "@/shared/lib/search";

const PAGE = 20;
const ALL = "all";
const FADE = "transition-opacity duration-[var(--fw-duration-fast)]";
const FILTER_FROM = 6; // fewer rows are read at a glance
const HERO =
  "overflow-hidden rounded-lg border border-line bg-surface phone:rounded-none phone:border-0 phone:bg-transparent";

export interface PaymentReconciliationProps {
  profileId: string;
  filters: PaymentFilters;
  period: DateRange;
}

export function PaymentReconciliation({ profileId, filters, period }: PaymentReconciliationProps) {
  const report = useGetPaymentReconciliationQuery(
    { profileId, filters, from: period.from ?? undefined, to: period.to ?? undefined },
    SLOW_LIVE_QUERY,
  );
  // Another period dims the shown report until it arrives; one that fails never leaves the old amounts under it.
  const failed = report.error !== undefined && !report.currentData;
  const data = failed ? undefined : report.data;
  const stale = data !== undefined && !report.currentData;
  // A token with no money gets no row, but a delay on its network still counts: money may be on its way there.
  const all = data?.assets ?? [];
  const assets = all.filter((a) => !isQuiet(a));
  const settled = all.every((a) => assetState(a) === ASSET_STATES.clear);
  const showStore = new Set(all.map((a) => a.storeId)).size > 1;
  const only = assets.length === 1 ? assets[0] : undefined;
  return (
    <section aria-labelledby="reconciliation-title" className="flex flex-col gap-4">
      <h2 id="reconciliation-title" className="sr-only">
        {COPY.title}
      </h2>
      {report.isError && data ? (
        <LoadError
          inline
          message={COPY.failed}
          onRetry={() => void report.refetch()}
          retrying={report.isFetching}
        />
      ) : null}
      <div
        aria-busy={(!data && !failed) || stale || undefined}
        className={cx("flex flex-col gap-4", FADE, stale && "opacity-60")}
      >
        {failed ? (
          <div className="fw-panel">
            <LoadError
              message={COPY.failed}
              onRetry={() => void report.refetch()}
              retrying={report.isFetching}
            />
          </div>
        ) : !data ? (
          <>
            <div className={HERO}>
              <ReconciliationSum hero />
            </div>
            <div className="fw-panel overflow-hidden">
              <ReconciliationSkeleton />
            </div>
          </>
        ) : assets.length === 0 ? (
          <>
            <ReconciliationSummary assets={all} />
            <div className="fw-panel">
              <EmptyState compact icon={Scale} title={COPY.none} />
            </div>
          </>
        ) : (
          <>
            <ReconciliationSummary assets={all} />
            {only ? (
              <OneToken asset={only} showStore={showStore} settled={settled} />
            ) : (
              <>
                <div className={HERO}>
                  <ReconciliationSum hero flow={usdFlow(assets)} settled={settled} amount={usd} />
                </div>
                <TokenList assets={assets} showStore={showStore} />
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}

const usd = (cents: bigint, className?: string) => (
  <Money className={className} baseUnits={cents} decimals={USD_DECIMALS} token={MONEY_COPY.usd} />
);

/** One token needs no table: its own amounts are the sum. */
function OneToken({
  asset,
  showStore,
  settled,
}: {
  asset: ReconciliationAsset;
  showStore: boolean;
  settled: boolean;
}) {
  return (
    <>
      <div className={HERO}>
        <div className="flex items-center justify-between gap-4 border-b border-line px-4 py-3 sm:px-5 xl:px-6 phone:flex-col phone:border-0 phone:px-0">
          <TokenMark chainId={asset.chainId} symbol={asset.symbol} />
          {showStore ? (
            <span className="max-w-full truncate text-sm text-muted">
              {asset.storeName ?? COPY.profilePayments}
            </span>
          ) : null}
        </div>
        <AssetSum hero asset={asset} settled={settled} />
      </div>
      <AssetNotes asset={asset} />
    </>
  );
}

function TokenList({
  assets,
  showStore,
}: {
  assets: readonly ReconciliationAsset[];
  showStore: boolean;
}) {
  const filterable = assets.length >= FILTER_FROM;
  const [search, setQuery] = useState("");
  const query = filterable ? search : ""; // another period can take the controls away
  const [only, setOnly] = useState<string>(ALL);
  const [count, setCount] = useState(PAGE);
  const found = assets.filter(
    (a) => tokenMatches(a, query) || foldText(a.storeName ?? "").includes(foldText(query.trim())),
  );
  const tally = Object.values(ASSET_STATES)
    .map((state) => ({ state, n: found.filter((a) => assetState(a) === state).length }))
    .filter((t) => t.n > 0);
  // A refresh can empty the picked status; the list then shows every row again.
  const status = filterable && tally.some((t) => t.state === only) ? only : ALL;
  const listed = status === ALL ? found : found.filter((a) => assetState(a) === status);
  const shown = listed.slice(0, count);
  return (
    <>
      {filterable ? (
        <div className="flex flex-wrap items-center gap-3">
          <SearchField
            label={COPY.search}
            placeholder={COPY.searchPlaceholder}
            value={query}
            onValueChange={(value) => {
              setQuery(value);
              setCount(PAGE);
            }}
            className="min-w-0 flex-[1_1_16rem]"
          />
          {tally.length > 1 ? (
            <SegmentedControl
              label={COPY.statusFilter}
              value={status}
              onValueChange={(value) => {
                setOnly(value);
                setCount(PAGE);
              }}
              options={[
                { value: ALL, label: COPY.all(found.length) },
                ...tally.map((t) => ({ value: t.state, label: `${COPY.states[t.state]} ${t.n}` })),
              ]}
            />
          ) : null}
        </div>
      ) : null}
      <div className="fw-panel flex flex-col overflow-hidden">
        {shown.length === 0 ? (
          <NoMatch compact onClear={() => setQuery("")} clearLabel={COPY.clearSearch} />
        ) : (
          <ReconciliationTable assets={shown} showStore={showStore} />
        )}
        {listed.length > shown.length ? (
          <div className="border-t border-line px-4 py-2.5 sm:px-5">
            <Button size="sm" variant="secondary" onClick={() => setCount((n) => n + PAGE)}>
              {COPY.more(Math.min(PAGE, listed.length - shown.length))}
            </Button>
          </div>
        ) : null}
      </div>
    </>
  );
}
