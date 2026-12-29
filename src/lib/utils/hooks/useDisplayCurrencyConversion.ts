import useSWR from "swr"
import { Currency, Portfolio } from "types/beancounter"
import { ccyKey, simpleFetcher } from "@utils/api/fetchHelper"
import { useHoldingState } from "@lib/holdings/holdingState"
import { convertAt } from "@lib/currency"
import { convertTotals, type Totals } from "@lib/holdings/convertTotals"
import { useFxRate } from "@hooks/useFxRate"

const SWR_CURRENCIES_CONFIG = {
  revalidateOnFocus: false,
  dedupingInterval: 60_000,
}

export interface DisplayCurrencyConversion {
  /**
   * Convert a value using the current FX rate. Not known (null) when the value
   * or the rate is not.
   */
  convert: (value: number | null) => number | null
  /** The amounts of a total, and its currency, as {@link convert}. */
  convertTotals: <T extends Totals>(totals: T) => T
  /**The effective currency symbol for display */
  currencySymbol: string
  /** The effective currency code for display */
  currencyCode: string
  /**Whether a custom display currency is active */
  isCustomCurrency: boolean
  /** Whether the FX rate is still loading */
  isLoading: boolean
}

interface UseDisplayCurrencyConversionProps {
  /** The source currency (what the values are denominated in) */
  sourceCurrency: Currency | undefined
  /**The portfolio for PORTFOLIO/BASE mode resolution*/
  portfolio: Portfolio
}

/**
 * Hook to handle display currency conversion.
 * An amount and its label always belong together: both change once the rate is
 * in.
 */
export function useDisplayCurrencyConversion({
  sourceCurrency,
  portfolio,
}: UseDisplayCurrencyConversionProps): DisplayCurrencyConversion {
  const holdingState = useHoldingState()
  const displayCurrencyOption = holdingState.displayCurrency
  const mode = displayCurrencyOption.mode
  const customCode = displayCurrencyOption.customCode

  // Currencies are only needed when CUSTOM mode is active. Gating the SWR
  // key on the mode keeps the request off the hot path for non-CUSTOM use.
  // The /api/currencies key is shared with useCurrencies / usePortfolios so
  // SWR collapses concurrent consumers across the tree to one fetch.
  const { data: currenciesData, isLoading: currenciesLoading } = useSWR<{
    data: Currency[]
  }>(
    mode === "CUSTOM" && customCode ? ccyKey : null,
    simpleFetcher(ccyKey),
    SWR_CURRENCIES_CONFIG,
  )
  // Guard against a malformed /api/currencies payload (object instead of
  // array). A bare truthiness check let a non-array through and `.find` threw
  // "t.find is not a function" (BC-VIEW-3Q).
  const currencies = Array.isArray(currenciesData?.data)
    ? currenciesData.data
    : []

  const customCurrency =
    mode === "CUSTOM" && customCode && currencies
      ? (currencies.find((c) => c.code === customCode) ?? null)
      : null

  // Determine target currency synchronously for non-CUSTOM modes.
  let targetCurrency: Currency | null
  if (mode === "TRADE") {
    targetCurrency = sourceCurrency || null
  } else if (mode === "PORTFOLIO") {
    targetCurrency = portfolio.currency
  } else if (mode === "BASE") {
    targetCurrency = portfolio.base
  } else if (mode === "CUSTOM" && customCode) {
    targetCurrency = customCurrency
  } else {
    targetCurrency = sourceCurrency || null
  }

  const { rate, isPending: ratePending } = useFxRate(
    sourceCurrency?.code,
    targetCurrency?.code,
  )
  // Until the rate is in, amounts stay in their own currency, and say so.
  const shownCurrency =
    ratePending || !targetCurrency ? sourceCurrency : targetCurrency
  const fxRate = ratePending ? 1 : rate

  // CUSTOM-mode pending tracks SWR's isLoading rather than !customCurrency
  // so an invalid customCode (one absent from the response) clears loading
  // when the fetch resolves. Otherwise the hook would stay stuck on the
  // first render after the bad code was selected (downstream falls back to
  // sourceCurrency at rate 1 — the right UX for a missing code).
  const customFetchPending =
    mode === "CUSTOM" && !!customCode && currenciesLoading
  const isLoading = customFetchPending || ratePending

  const convert = (value: number | null): number | null =>
    convertAt(value, fxRate)

  const currencySymbol = shownCurrency?.symbol || "$"
  const currencyCode = shownCurrency?.code || ""
  const isCustomCurrency = mode === "CUSTOM"

  return {
    convert,
    convertTotals: (totals) =>
      shownCurrency ? convertTotals(totals, convert, shownCurrency) : totals,
    currencySymbol,
    currencyCode,
    isCustomCurrency,
    isLoading,
  }
}

/**
 * Get the currency list. SWR-backed so consumers share a single in-flight
 * request with usePortfolios / useDisplayCurrencyConversion.
 */
export function useCurrencies(): {
  currencies: Currency[]
  isLoading: boolean
} {
  const { data, isLoading } = useSWR<{ data: Currency[] }>(
    ccyKey,
    simpleFetcher(ccyKey),
    SWR_CURRENCIES_CONFIG,
  )
  return {
    // `?? []` only guards null/undefined; a truthy non-array payload would
    // still reach `.filter` consumers and throw (BC-VIEW-3Q).
    currencies: Array.isArray(data?.data) ? data.data : [],
    isLoading,
  }
}
