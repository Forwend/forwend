"use client";

import { useState } from "react";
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

const ROW = "grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]";

export function BusinessOverview() {
  const { profile, openReceive, openSend } = useAppSession();
  const [range, setRange] = useState<HistoryRange>(DEFAULT_RANGE);
  const days = HISTORY_RANGES[range];
  const rangeName = BALANCES_COPY.rangeNames[range];
  const { balances, prices, failed, retry } = usePricedBalances(profile.profileId);
  const history = usePricedHistory(profile.profileId, days);

  // data keeps the last range's line while the next loads; figures wait for their own range.
  const received = history.data
    ? historySeries(history.data, HISTORY_FIELDS.received, prices)
    : null;
  const receivedNow = history.currentData
    ? historySeries(history.currentData, HISTORY_FIELDS.received, prices)
    : null;
  const sentNow = history.currentData
    ? historySeries(history.currentData, HISTORY_FIELDS.sent, prices)
    : null;

  return (
    <div className="flex flex-col gap-4">
      <PageTitle>
        <span className="sr-only">{profileLabel(profile)} </span>
        {COPY.overview}
      </PageTitle>

      <div className={ROW}>
        <BalanceCard
          profileId={profile.profileId}
          balances={balances}
          prices={prices}
          failed={failed}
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
