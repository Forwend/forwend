import {
  useGetBalanceHistoryQuery,
  useGetBalancesQuery,
} from "@/features/balances/api/balances-api";
import { BALANCE_HISTORY_QUERY, BALANCES_QUERY } from "@/features/balances/constants/balances";
import { balancesFailed } from "@/features/balances/lib/balances";
import { useGetPricesQuery } from "@/features/prices/api/prices-api";
import { PRICES_QUERY } from "@/features/prices/constants/prices";

// Balances wait for the prices, so a total never shows no prices for prices on their way.
export function usePricedBalances(profileId: string) {
  const balances = useGetBalancesQuery(profileId, BALANCES_QUERY);
  const priced = useGetPricesQuery(undefined, PRICES_QUERY);
  return {
    balances: priced.isLoading ? null : (balances.currentData ?? null),
    prices: priced.currentData?.prices,
    failed: balancesFailed(balances),
    retrying: balances.isFetching,
    retry: () => void balances.refetch(),
  };
}

export function usePricedHistory(profileId: string, days: number) {
  const history = useGetBalanceHistoryQuery({ profileId, days }, BALANCE_HISTORY_QUERY);
  const priced = useGetPricesQuery(undefined, PRICES_QUERY);
  const waiting = priced.isLoading;
  return {
    ...history,
    data: waiting ? undefined : history.data,
    currentData: waiting ? undefined : history.currentData,
    prices: priced.currentData?.prices,
  };
}
