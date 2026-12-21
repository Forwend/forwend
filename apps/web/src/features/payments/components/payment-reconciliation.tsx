"use client";

import {
  Button,
  cx,
  DateRangePicker,
  EmptyState,
  SearchField,
  SegmentedControl,
} from "@forwend/ui-web";
import { Scale } from "lucide-react";
import { useState } from "react";
import { useGetPaymentReconciliationQuery } from "@/features/payments/api/payments-api";
import {
  ReconciliationSummary,
  ReconciliationSummarySkeleton,
  ReconciliationTotals,
} from "@/features/payments/components/reconciliation-summary";
import {
  ReconciliationSkeleton,
  ReconciliationTable,
} from "@/features/payments/components/reconciliation-table";
import { RECONCILIATION_COPY as COPY } from "@/features/payments/constants/payments-copy";
import { ASSET_STATES, assetState, isQuiet } from "@/features/payments/lib/reconciliation";
import type { PaymentFilters } from "@/features/payments/types/payments";
import { LoadError } from "@/shared/components/load-error";
import { NoMatch } from "@/shared/components/no-match";
import { SLOW_LIVE_QUERY } from "@/shared/config/refresh";
import { tokenMatches } from "@/shared/lib/chains";
import { foldText } from "@/shared/lib/search";

const PAGE = 20;
const ALL = "all";
const FADE = "transition-opacity duration-[var(--fw-duration-fast)]";
const SEARCH_FROM = 6; // fewer rows are read at a glance

export interface PaymentReconciliationProps {
  profileId: string;
  filters: PaymentFilters;
}

export function PaymentReconciliation({ profileId, filters }: PaymentReconciliationProps) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const report = useGetPaymentReconciliationQuery(
    { profileId, filters, from: from || undefined, to: to || undefined },
    SLOW_LIVE_QUERY,
  );
  // Another period dims the shown report until it arrives; one that fails never leaves the old amounts under it.
  const failed = report.error !== undefined && !report.currentData;
  const data = failed ? undefined : report.data;
  const stale = data !== undefined && !report.currentData;
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState<string>(ALL);
  const [showQuiet, setShowQuiet] = useState(false);
  const [count, setCount] = useState(PAGE);
  const assets = data?.assets ?? [];
  const moved = assets.filter((a) => !isQuiet(a));
  const found = assets.filter(
    (a) => tokenMatches(a, query) || foldText(a.storeName ?? "").includes(foldText(query.trim())),
  );
  const active = query || showQuiet ? found : moved;
  const tally = Object.values(ASSET_STATES)
    .map((state) => ({ state, n: active.filter((a) => assetState(a) === state).length }))
    .filter((t) => t.n > 0);
  // A refresh can empty the picked status; the list then shows every row again.
  const status = tally.some((t) => t.state === only) ? only : ALL;
  const listed = status === ALL ? active : active.filter((a) => assetState(a) === status);
  const quiet = found.length - active.length;
  const shown = listed.slice(0, count);
  const showStore = new Set(assets.map((a) => a.storeId)).size > 1;
  return (
    <section aria-labelledby="reconciliation-title" className="flex flex-col gap-4">
      <h2 id="reconciliation-title" className="sr-only">
        {COPY.title}
      </h2>
      {assets.length > 0 ? (
        <div className={cx(FADE, stale && "opacity-60")}>
          <ReconciliationSummary assets={assets} />
          {moved.length > 1 ? (
            <div className="mt-4">
              <ReconciliationTotals assets={assets} />
            </div>
          ) : null}
        </div>
      ) : report.isLoading ? (
        <ReconciliationSummarySkeleton />
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        {assets.length >= SEARCH_FROM ? (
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
        ) : null}
        <div className="w-full sm:w-auto">
          <DateRangePicker
            label={COPY.period}
            hideLabel
            value={{ from: from || null, to: to || null }}
            note={COPY.periodNote}
            clearLabel={COPY.clearPeriod}
            onChange={(range) => {
              setFrom(range.from ?? "");
              setTo(range.to ?? "");
            }}
          />
        </div>
        {tally.length > 1 ? (
          <SegmentedControl
            label={COPY.statusFilter}
            value={status}
            onValueChange={(value) => {
              setOnly(value);
              setCount(PAGE);
            }}
            options={[
              { value: ALL, label: COPY.all(active.length) },
              ...tally.map((t) => ({ value: t.state, label: `${COPY.states[t.state]} ${t.n}` })),
            ]}
          />
        ) : null}
      </div>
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
        className={cx("fw-panel flex flex-col overflow-hidden", FADE, stale && "opacity-60")}
      >
        {failed ? (
          <LoadError
            message={COPY.failed}
            onRetry={() => void report.refetch()}
            retrying={report.isFetching}
          />
        ) : !data ? (
          <ReconciliationSkeleton />
        ) : assets.length === 0 ? (
          <EmptyState compact icon={Scale} title={COPY.none} />
        ) : shown.length === 0 ? (
          query ? (
            <NoMatch compact onClear={() => setQuery("")} clearLabel={COPY.clearSearch} />
          ) : (
            <EmptyState compact icon={Scale} title={COPY.allQuiet} />
          )
        ) : (
          <ReconciliationTable
            assets={shown}
            showStore={showStore}
            openFirst={moved.length === 1 && active.length === 1}
          />
        )}
        {listed.length > shown.length || quiet > 0 ? (
          <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5 sm:px-5">
            {listed.length > shown.length ? (
              <Button size="sm" variant="secondary" onClick={() => setCount((n) => n + PAGE)}>
                {COPY.more(Math.min(PAGE, listed.length - shown.length))}
              </Button>
            ) : null}
            {quiet > 0 ? (
              <Button size="sm" variant="ghost" onClick={() => setShowQuiet(true)}>
                {COPY.showQuiet(quiet)}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
