import { useMemo } from "react"
import useSwr from "swr"
import { Portfolio, Currency, HoldingContract } from "types/beancounter"
import { portfoliosKey, simpleFetcher, ccyKey } from "@utils/api/fetchHelper"
import { useDisplayCurrency } from "@hooks/useDisplayCurrency"
import { portfolioCurrencyCodes } from "@lib/wealth/displayCurrency"
import { useWealthHoldings } from "@components/features/wealth/useWealthHoldings"

export interface UseNetWorthDataResult {
  portfolios: Portfolio[]
  holdingsData: HoldingContract | undefined
  currencies: Currency[]
  displayCurrency: Currency | null
  setDisplayCurrency: (c: Currency) => void
  isLoading: boolean
}

/**
 * Fetches the supporting data around a Net Worth view — portfolios,
 * aggregated holdings (for the allocation charts) and currencies. The
 * headline itself comes from svc-position via `useNetWorth`; nothing here sums
 * or classifies.
 *
 * wealth.tsx is NOT refactored to consume this hook — the page has
 * additional state (sort, collapse, TWR visibility) that makes a
 * low-risk extraction harder than it's worth.
 *
 * @param excludedPortfolioIds - Left out of the holdings, as they are of the
 *   headline. When omitted, all portfolios are fetched.
 */
export function useNetWorthData(
  excludedPortfolioIds?: string[],
): UseNetWorthDataResult {
  const { data: portfolioData, isLoading: portfolioLoading } = useSwr(
    portfoliosKey,
    simpleFetcher(portfoliosKey),
  )

  const portfolios: Portfolio[] = useMemo(
    () => portfolioData?.data || [],
    [portfolioData?.data],
  )

  const { data: currencyData } = useSwr<{ data: Currency[] }>(
    ccyKey,
    simpleFetcher(ccyKey),
  )

  const currencies = useMemo(
    () => currencyData?.data || [],
    [currencyData?.data],
  )

  const sourceCurrencyCodes = useMemo(
    () => portfolioCurrencyCodes(portfolios),
    [portfolios],
  )

  const { displayCurrency, setDisplayCurrency } = useDisplayCurrency(
    currencies,
    sourceCurrencyCodes,
  )
  const { holdings: holdingsData, isLoading: holdingsLoading } =
    useWealthHoldings(displayCurrency, excludedPortfolioIds, portfolios)

  // Holdings only feed the allocation charts, but they stay in the gate: the
  // charts read an absent payload as "no allocation data", which must never
  // show for a pot that is merely still in flight.
  const isLoading = portfolioLoading || holdingsLoading || !displayCurrency

  return {
    portfolios,
    holdingsData,
    currencies,
    displayCurrency,
    setDisplayCurrency,
    isLoading,
  }
}
