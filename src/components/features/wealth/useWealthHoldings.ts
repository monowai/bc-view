import useSwr from "swr"
import type { Currency, HoldingContract, Portfolio } from "types/beancounter"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { aggregatedHoldingsQueryUrl } from "@utils/api/client/holdings"
import { wealthQuery } from "@components/features/wealth/useNetWorth"

/**
 * The holdings behind {@link useNetWorth}, asked for with the same query:
 * their PORTFOLIO values are in the display currency, and come to its
 * `holdingsValue`.
 */
export function useWealthHoldings(
  displayCurrency: Currency | null,
  excludedPortfolioIds?: string[],
  portfolios: Portfolio[] = [],
): { holdings: HoldingContract | undefined; isLoading: boolean } {
  const query = wealthQuery(displayCurrency, excludedPortfolioIds, portfolios)
  const key = query && aggregatedHoldingsQueryUrl(query)
  const { data, isLoading } = useSwr<{ data: HoldingContract }>(
    key,
    key ? simpleFetcher(key) : null,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 60000,
    },
  )
  return { holdings: data?.data, isLoading }
}
