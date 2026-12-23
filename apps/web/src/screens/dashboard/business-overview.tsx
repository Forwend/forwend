"use client";

import { useMemo, useState } from "react";
import {
  DEFAULT_RANGE,
  HISTORY_FIELDS,
  HISTORY_RANGES,
} from "@/features/balances/constants/balance-history";
import { BALANCES_COPY } from "@/features/balances/constants/balances-copy";
import { usePricedBalances, usePricedHistory } from "@/features/balances/hooks/use-priced-balances";
import { historySeries } from "@/features/balances/lib/balance-history";
import type { HistoryRange } from "@/features/balances/types/balance-history";
import { OwedToYou } from "@/features/invoices/components/owed-to-you";
import { LatestPayments } from "@/features/payments/components/latest-payments";
import { PERMISSIONS, PROFILE_KINDS } from "@/features/profiles/constants/profile";
import { useAppSession } from "@/features/profiles/hooks/use-app-session";
import { can, profileLabel } from "@/features/profiles/lib/profile";
import { AssetsCard } from "@/screens/dashboard/assets-card";
import { BalanceCard } from "@/screens/dashboard/balance-card";
import { BUSINESS_COPY as COPY } from "@/screens/dashboard/constants/business-copy";
import { OnItsWayCard } from "@/screens/dashboard/on-its-way-card";
import { ReceivedCard } from "@/screens/dashboard/received-card";
import { PageTitle } from "@/shared/components/page-title";

// Phones flatten the rows into one column, with the latest payments right under the balance.
const ROW =
  "grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] phone:contents";

export function BusinessOverview() {
  const { profile, openReceive, openSend } = useAppSession();
  const [range, setRange] = useState<HistoryRange>(DEFAULT_RANGE);
  const days = HISTORY_RANGES[range];
  const rangeName = BALANCES_COPY.rangeNames[range];
  const { balances, prices, failed, retrying, retry } = usePricedBalances(profile.profileId);
  const history = usePricedHistory(profile.profileId, days);

  // data keeps the last range's line while the next loads; figures wait for their own range.
  const received = useMemo(
    () => (history.data ? historySeries(history.data, HISTORY_FIELDS.received, prices) : null),
    [history.data, prices],
  );
  const receivedNow = useMemo(
    () =>
      !history.currentData
        ? null
        : history.currentData === history.data
          ? received
          : historySeries(history.currentData, HISTORY_FIELDS.received, prices),
    [history.currentData, history.data, received, prices],
  );
  const sentNow = useMemo(
    () =>
      history.currentData ? historySeries(history.currentData, HISTORY_FIELDS.sent, prices) : null,
    [history.currentData, prices],
  );

  return (
    <div className="flex flex-col gap-4 phone:gap-7">
      <PageTitle className="sr-only">
        {profileLabel(profile)} {COPY.overview}
      </PageTitle>

      <div className={ROW}>
        <BalanceCard
          profileId={profile.profileId}
          balances={balances}
          failed={failed}
          retrying={retrying}
          onRetry={retry}
          merchant={profile.kind === PROFILE_KINDS.merchant}
          canBill={can(profile, PERMISSIONS.invoicesWrite)}
          onReceive={openReceive}
          onSend={openSend}
        />
        <OnItsWayCard balances={balances} prices={prices} failed={failed} onRetry={retry} />
      </div>

      <div className={ROW}>
        <ReceivedCard
          range={range}
          days={days}
          onRange={setRange}
          rangeName={rangeName}
          received={received}
          receivedNow={receivedNow}
          sentNow={sentNow}
          transfers={
            history.currentData
              ? {
                  count: history.currentData.transfersIn,
                  more: history.currentData.transfersInMore,
                }
              : null
          }
          loading={!history.data && !history.isError}
          fetching={history.isFetching && !history.currentData}
          failed={history.isError}
          onRetry={() => void history.refetch()}
        />
        <AssetsCard balances={balances} failed={failed} onRetry={retry} prices={prices} />
      </div>

      <div className={ROW}>
        <LatestPayments profileId={profile.profileId} />
        <OwedToYou profileId={profile.profileId} />
      </div>
    </div>
  );
}
