import { useMemo, useCallback } from "react"
import useSwr from "swr"
import { Portfolio, Currency } from "types/beancounter"
import { ccyKey, portfoliosKey, simpleFetcher } from "@utils/api/fetchHelper"
import { useFxRates } from "./useFxRates"
import { refreshNetWorth } from "@lib/wealth/refreshNetWorth"
import { deletePortfolio as requestPortfolioDelete } from "@utils/api/client/portfolios"

interface UsePortfoliosResult {
  portfolios: Portfolio[]
  currencies: Currency[]
  displayCurrency: Currency | null
  setDisplayCurrency: (currency: Currency) => void
  fxRates: Record<string, number>
  fxRatesReady: boolean
  error: Error | undefined
  isLoading: boolean
  mutate: () => Promise<void>
  deletePortfolio: (id: string) => Promise<void>
}

/**
 * The user's portfolios and nothing else: no currencies, no FX rates. For a
 * caller that only needs to know which portfolios there are.
 */
export function usePortfolioList(): {
  portfolios: Portfolio[]
  error: Error | undefined
  isLoading: boolean
} {
  const { data, error } = useSwr(portfoliosKey, simpleFetcher(portfoliosKey))
  return { portfolios: data?.data || [], error, isLoading: !data && !error }
}

export function usePortfolios(): UsePortfoliosResult {
  const {
    data,
    mutate: mutateList,
    error,
  } = useSwr(portfoliosKey, simpleFetcher(portfoliosKey))
  // The net worth is of these portfolios, so it goes with them.
  const mutate = useCallback(async (): Promise<void> => {
    await Promise.all([refreshNetWorth(), mutateList()])
  }, [mutateList])

  // Shared SWR key with useCurrencies / useDisplayCurrencyConversion so all
  // consumers in a render tree collapse to one /api/currencies fetch.
  const { data: currenciesPayload } = useSwr<{ data: Currency[] }>(
    ccyKey,
    simpleFetcher(ccyKey),
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  )
  const currencies = currenciesPayload?.data ?? []

  const sourceCurrencyCodes = useMemo(
    () => (data?.data || []).map((p: Portfolio) => p.base.code),
    [data?.data],
  )

  const {
    displayCurrency,
    setDisplayCurrency,
    fxRates,
    fxReady: fxRatesReady,
  } = useFxRates(currencies, sourceCurrencyCodes)

  const deletePortfolio = useCallback(
    async (id: string): Promise<void> => {
      const response = await requestPortfolioDelete(id)
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(
          errorData?.message ||
            errorData?.error ||
            "Failed to delete portfolio",
        )
      }
      await mutate()
    },
    [mutate],
  )

  return {
    portfolios: data?.data || [],
    currencies,
    displayCurrency,
    setDisplayCurrency,
    fxRates,
    fxRatesReady,
    error,
    isLoading: !data && !error,
    mutate,
    deletePortfolio,
  }
}
