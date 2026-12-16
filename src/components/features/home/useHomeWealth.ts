import { useMemo } from "react"
import useSwr from "swr"
import type { Currency, NetWorth, Portfolio } from "types/beancounter"
import { ccyKey, portfoliosKey, simpleFetcher } from "@utils/api/fetchHelper"
import { useDefaultDisplayCurrency } from "@hooks/useDefaultDisplayCurrency"
import { useNetWorth } from "@components/features/wealth/useNetWorth"
import { portfolioCurrencyCodes } from "@lib/wealth/displayCurrency"
import { netWorthHoldingsHref } from "@lib/holdings/aggregatedPath"

/**
 * The net worth for the home page, in the currency the wealth page opens in.
 * svc-position totals it in that one currency; nothing is converted or summed
 * here, and no FX rate is fetched.
 */
export function useHomeWealth(): {
  netWorth: NetWorth | undefined
  /** The total will not arrive: a request it depends on failed. */
  failed: boolean
  /** The display currency's symbol; empty until it is known. */
  symbol: string
  /** The holdings that add up to the total, as the wealth page links them. */
  holdingsHref: string
} {
  const { data: currencyData, error: currencyError } = useSwr<{
    data: Currency[]
  }>(ccyKey, simpleFetcher(ccyKey))
  const { data: portfolioData } = useSwr<{ data: Portfolio[] }>(
    portfoliosKey,
    simpleFetcher(portfoliosKey),
  )
  const currencies = useMemo(
    () => currencyData?.data ?? [],
    [currencyData?.data],
  )
  const sourceCurrencyCodes = useMemo(
    () => portfolioCurrencyCodes(portfolioData?.data ?? []),
    [portfolioData?.data],
  )
  const displayCurrency = useDefaultDisplayCurrency(
    currencies,
    sourceCurrencyCodes,
  )
  const { netWorth, error } = useNetWorth(displayCurrency)
  return {
    netWorth,
    failed: Boolean(error) || (Boolean(currencyError) && !currencyData),
    symbol: displayCurrency?.symbol ?? "",
    holdingsHref: netWorthHoldingsHref(portfolioData?.data ?? []),
  }
}
