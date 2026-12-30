import useSwr from "swr"
import { LeftOut, Portfolio } from "types/beancounter"
import { aggregatePerformance } from "@utils/api/client/holdings"

/**
 * Aggregated performance shape mirroring the backend
 * `AggregatedPerformanceDataPoint` contract.
 *
 * Composite TWR (`growthOf1000`, `cumulativeReturn`) is chained sub-period
 * over the portfolios taken together, in display currency; null from the first
 * day they are worth less than nothing. Period
 * metrics (`netContributions`, `cumulativeDividends`, `investmentGain`) are
 * baselined from `series[0]` — zero at t=0.
 */
export interface AggregatedDataPoint {
  date: string
  marketValue: number | null
  netContributions: number | null
  lifetimeContributions: number | null
  /** Dividends alone. */
  cumulativeDividends: number | null
  /** Dividends, other income of a holding and interest on cash. Absent from an older svc-position. */
  cumulativeIncome?: number | null
  investmentGain: number | null
  growthOf1000: number | null
  cumulativeReturn: number | null
}

export interface AggregatedPerformance {
  series: AggregatedDataPoint[]
  /**
   * Aggregate money-weighted return (XIRR) for the window, annualised
   * decimal (0.10 = +10% p.a.). Null when the backend couldn't compute
   * (insufficient flows / solver failure). For windows shorter than a year
   * the backend does not annualise it — consumers should label
   * sub-year values as "cumulative", not "p.a."
   */
  xirr: number | null
  /** Holdings that are in none of the figures. */
  leftOut: LeftOut[]
  isLoading: boolean
  error: Error | undefined
}

interface AggregateApiResponse {
  data: {
    series: AggregatedDataPoint[]
    xirr?: number | null
    leftOut?: LeftOut[]
  }
}

/**
 * Fetches a backend-aggregated composite TWR series.
 *
 * The backend (`POST /performance/aggregate`) does all the work: pulls each
 * portfolio's cached TWR, FX-converts to `displayCurrencyCode`, builds the
 * union of valuation dates, chains sub-period AUM-weighted composite TWR,
 * and baselines period-relative metrics.
 */
export function useAggregatedPerformance(
  portfolios: Portfolio[],
  months: number,
  displayCurrencyCode: string | null,
  enabled: boolean,
): AggregatedPerformance {
  const portfolioCodes = portfolios.map((p) => p.code)
  const key =
    enabled && portfolioCodes.length > 0 && displayCurrencyCode
      ? `aggregated-perf:${portfolioCodes.join(",")}:${months}:${displayCurrencyCode}`
      : null

  const { data, isLoading, error } = useSwr<{
    series: AggregatedDataPoint[]
    xirr: number | null
    leftOut: LeftOut[]
  }>(
    key,
    async () => {
      const res = await aggregatePerformance({
        portfolioCodes,
        months,
        displayCurrency: displayCurrencyCode,
      })
      if (!res.ok) {
        throw new Error(`Aggregate request failed: ${res.status}`)
      }
      const json: AggregateApiResponse = await res.json()
      return {
        series: json.data?.series ?? [],
        xirr: json.data?.xirr ?? null,
        leftOut: json.data?.leftOut ?? [],
      }
    },
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 60000,
    },
  )

  return {
    series: data?.series ?? [],
    xirr: data?.xirr ?? null,
    leftOut: data?.leftOut ?? [],
    isLoading,
    error,
  }
}
