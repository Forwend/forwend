import {
  useGetBalanceHistoryQuery,
  useGetBalancesQuery,
} from "@/features/balances/api/balances-api";
import { useGetPricesQuery } from "@/features/prices/api/prices-api";
import { PRICES_QUERY } from "@/features/prices/constants/prices";
import { LIVE_QUERY, SLOW_LIVE_QUERY } from "@/shared/config/refresh";

// Balances wait for the prices, so a total never shows no prices for prices on their way.
export function usePricedBalances(profileId: string) {
  const balances = useGetBalancesQuery(profileId, LIVE_QUERY);
  const priced = useGetPricesQuery(undefined, PRICES_QUERY);
  return {
    balances: priced.isLoading ? null : (balances.currentData ?? null),
    prices: priced.currentData?.prices,
    failed: balances.isError,
    retry: () => void balances.refetch(),
  };
}

export function usePricedHistory(profileId: string, days: number) {
  const history = useGetBalanceHistoryQuery({ profileId, days }, SLOW_LIVE_QUERY);
  const priced = useGetPricesQuery(undefined, PRICES_QUERY);
  const waiting = priced.isLoading;
  return {
    ...history,
    data: waiting ? undefined : history.data,
    currentData: waiting ? undefined : history.currentData,
    prices: priced.currentData?.prices,
  };
}
