"use client";

import { BalanceHero } from "@/features/balances/components/balance-hero";
import { BalanceHistoryCard } from "@/features/balances/components/balance-history-card";
import { MoneyActions } from "@/features/balances/components/money-actions";
import { MoneyFlowCard } from "@/features/balances/components/money-flow-card";
import { usePricedBalances } from "@/features/balances/hooks/use-priced-balances";
import { useAppSession } from "@/features/profiles/hooks/use-app-session";
import { profileLabel } from "@/features/profiles/lib/profile";
import { TransactionsTable } from "@/features/transactions/components/transactions-table";
import { TRANSACTIONS_COPY } from "@/features/transactions/constants/transactions-copy";
import { AssetsCard } from "@/screens/dashboard/assets-card";

const RECENT = 6;
const ROW =
  "grid grid-cols-[minmax(0,1fr)] gap-4 phone:contents xl:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)]";

export function PersonalOverview() {
  const { profile, openReceive, openRequest, openSend, openTransfer } = useAppSession();
  const { balances, prices, failed, retrying, retry } = usePricedBalances(profile.profileId);
  return (
    <div className="flex flex-col gap-4 phone:gap-7">
      <h1 className="sr-only">{profileLabel(profile)} overview</h1>
      <div className={ROW}>
        <BalanceHero
          profileId={profile.profileId}
          balances={balances}
          failed={failed}
          retrying={retrying}
          onRetry={retry}
          className="xl:self-start"
          actions={
            <MoneyActions
              onReceive={openReceive}
              onRequest={openRequest}
              onSend={openSend}
              onTransfer={openTransfer}
            />
          }
        />
        <AssetsCard balances={balances} failed={failed} onRetry={retry} prices={prices} />
      </div>
      <div className={ROW}>
        <BalanceHistoryCard profileId={profile.profileId} />
        <MoneyFlowCard profileId={profile.profileId} />
      </div>
      <div className="contents phone:order-1 phone:block">
        <TransactionsTable
          profileId={profile.profileId}
          title={TRANSACTIONS_COPY.recentTransactions}
          preview={RECENT}
        />
      </div>
    </div>
  );
}
