import useSwr from "swr"
import {
  Currency,
  NetWorth,
  NetWorthResponse,
  Portfolio,
} from "types/beancounter"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { netWorthUrl } from "@utils/api/client/holdings"

export interface UseNetWorthResult {
  netWorth: NetWorth | undefined
  isLoading: boolean
  /** Whether a request is under way, `netWorth` being that of an earlier one. */
  isValidating: boolean
  /** Set when the request failed; `netWorth` is then undefined and not loading. */
  error: Error | undefined
}

/** What {@link wealthQuery} asks for is read again after a minute at the soonest. */
export const WEALTH_SWR_OPTIONS = {
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
  dedupingInterval: 60000,
}

/**
 * The query that asks svc-position for today's wealth in the display currency,
 * without the portfolios that are excluded; the same for every figure of a
 * page, so that they are of the same portfolios. Null when there is nothing to
 * ask for: the currency is not known yet, or no portfolio is left (without ids
 * svc-position answers for all of them).
 */
export function wealthQuery(
  displayCurrency: Currency | null,
  excludedPortfolioIds: string[] | undefined,
  portfolios: Portfolio[],
): string | null {
  if (!displayCurrency) return null
  const params = new URLSearchParams({
    asAt: "today",
    currency: displayCurrency.code,
  })
  if (excludedPortfolioIds !== undefined) {
    const excluded = new Set(excludedPortfolioIds)
    const includedIds = portfolios
      .filter((p) => !excluded.has(p.id))
      .map((p) => p.id)
    if (includedIds.length === 0) return null
    params.set("ids", includedIds.join(","))
  }
  return params.toString()
}

/**
 * Reads the net-worth headline from svc-position, in the display currency.
 *
 * The backend drives the numbers — nothing here converts, sums or
 * classifies. This hook only decides when to ask and which portfolios to
 * ask about.
 *
 * @param displayCurrency - Required by the endpoint; no fetch until known.
 * @param excludedPortfolioIds - See {@link wealthQuery}.
 * @param portfolios - The user's portfolios, needed to derive the included
 *   set when exclusions apply.
 */
export function useNetWorth(
  displayCurrency: Currency | null,
  excludedPortfolioIds?: string[],
  portfolios: Portfolio[] = [],
): UseNetWorthResult {
  const query = wealthQuery(displayCurrency, excludedPortfolioIds, portfolios)
  const key = query && netWorthUrl(query)

  const { data, isLoading, isValidating, error } = useSwr<
    NetWorthResponse,
    Error
  >(key, key ? simpleFetcher(key) : null, WEALTH_SWR_OPTIONS)

  return { netWorth: data?.data, isLoading, isValidating, error }
}
