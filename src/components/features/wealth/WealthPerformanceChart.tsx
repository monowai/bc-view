import React, { useState, useMemo } from "react"
import WealthSection from "@components/features/wealth/WealthSection"
import Alert from "@components/ui/Alert"
import LeftOutNote from "@components/ui/LeftOutNote"
import { Portfolio, Currency } from "types/beancounter"
import {
  TIME_RANGES,
  formatFull,
  percentOfCost,
} from "@lib/chart/performanceConstants"
import {
  formatCompactSymbol,
  formatSignedPercent,
  NO_FIGURE,
  signClass,
  formatKnown,
  gainLossClass,
} from "@lib/formatters"
import { useAggregatedPerformance } from "@hooks/useAggregatedPerformance"
import NoGrowth, { hasNoGrowth } from "@components/features/holdings/NoGrowth"
import { isLiquidPortfolio } from "@lib/wealth/liquidityGroups"
import dynamic from "next/dynamic"
import ChartPlaceholder from "@components/ui/ChartPlaceholder"

/** svc-position's `investmentGain`: over the period shown, not since the start. */
const VALUE_CHANGE_LESS_CONTRIBUTIONS = "Value change less contributions"

const GainAreaChart = dynamic(
  () => import("@components/features/holdings/GainAreaChart"),
  { ssr: false, loading: () => <ChartPlaceholder heightClass="h-72" /> },
)

interface WealthPerformanceChartProps {
  portfolios: Portfolio[]
  displayCurrency: Currency | null
  collapsed: boolean
  onToggle: () => void
}

const WealthPerformanceChart: React.FC<WealthPerformanceChartProps> = ({
  portfolios,
  displayCurrency,
  collapsed,
  onToggle,
}) => {
  const [months, setMonths] = useState(12)
  const sym = displayCurrency?.symbol || "$"

  // Restrict to liquid portfolios — Property-dominated portfolios distort TWR
  // because illiquid valuations move with appraisal cycles, not market prices.
  // Mirrors svc-retire's housing exclusion (HOUSING_CATEGORIES = {Property}).
  const liquidPortfolios = useMemo(
    () => portfolios.filter(isLiquidPortfolio),
    [portfolios],
  )
  const excludedCount = portfolios.length - liquidPortfolios.length

  const { series, xirr, leftOut, isLoading, error } = useAggregatedPerformance(
    liquidPortfolios,
    months,
    displayCurrency?.code ?? null,
    !collapsed,
  )

  // Compute stats from the last data point
  const stats = useMemo(() => {
    if (series.length === 0) return null
    const last = series[series.length - 1]
    return {
      twr: last.cumulativeReturn,
      growthOf1000: last.growthOf1000,
      marketValue: last.marketValue,
      contributed: last.netContributions, // period-only
      lifetimeContributed: last.lifetimeContributions,
      gain: last.investmentGain, // period gain
    }
  }, [series])

  // XIRR is the headline. svc-position gives a yearly rate for a year or more
  // and the return of the window below that. Label accordingly.
  const isAnnualised = months >= 12
  const headline = xirr ?? stats?.twr ?? null
  const fmtCompact = (v: number): string => formatCompactSymbol(v, sym, 1)
  const knownCompact = (v: number | null): string => formatKnown(v, fmtCompact)
  const fmtFull = (v: number): string => formatFull(v, sym)

  const isShown = !isLoading && !error && stats !== null
  const isOutside = hasNoGrowth(series, leftOut)

  return (
    <WealthSection
      title="Wealth Performance"
      icon="fa-chart-line"
      collapsed={collapsed}
      onToggle={onToggle}
      note={
        excludedCount > 0 && (
          <span
            className="text-xs text-gray-500"
            title={`Excludes ${excludedCount} property-dominated portfolio${excludedCount === 1 ? "" : "s"}. Tracking liquid AUM only.`}
          >
            (liquid only)
          </span>
        )
      }
    >
      <>
        {/* Time range tabs */}
        <div className="flex items-center mb-4">
          <div className="flex gap-1">
            {TIME_RANGES.map((range) => (
              <button
                key={range.label}
                onClick={() => setMonths(range.months)}
                className={`px-3 py-1 rounded text-xs font-medium tracking-wide transition-colors ${
                  months === range.months
                    ? "bg-wealth-600 text-white"
                    : "text-gray-500 hover:text-gray-800 hover:bg-gray-100"
                }`}
              >
                {range.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <Alert variant="error" className="p-6 text-center">
            <div className="text-loss font-medium mb-1">
              Failed to load performance data
            </div>
            <p className="text-sm text-gray-500">Please try again later</p>
          </Alert>
        )}

        {isLoading && (
          <div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
              {[0, 1, 2].map((i) => (
                <div key={i} className="space-y-2">
                  <div className="h-3 w-20 rounded bg-gray-100 animate-pulse" />
                  <div className="h-8 w-28 rounded bg-gray-100 animate-pulse" />
                  <div className="h-3 w-24 rounded bg-gray-100 animate-pulse" />
                </div>
              ))}
            </div>
            <div className="h-64 rounded bg-gray-50 animate-pulse" />
          </div>
        )}

        {!isLoading && !error && series.length === 0 && (
          <div className="rounded-lg border border-gray-200 bg-white p-8 text-center">
            <p className="text-gray-500">
              No performance data available for this period
            </p>
          </div>
        )}

        {isShown && isOutside && <NoGrowth leftOut={leftOut} />}

        {isShown && !isOutside && (
          <>
            <LeftOutNote leftOut={leftOut} />
            {/* Key metrics row — stacks on mobile, 3 columns from sm up.
                  divide-y on stacked, divide-x once side-by-side. */}
            <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-gray-100 mb-4 py-3 border-y border-gray-100">
              {/* Investment Return — XIRR primary, TWR secondary */}
              <div
                className="px-4 py-3 sm:py-0"
                title={
                  xirr !== null
                    ? "XIRR = money-weighted return on your actual cash flows. " +
                      "TWR (below) = strategy/market return, ignores when you contributed."
                    : "TWR cumulative return. XIRR unavailable for this window."
                }
              >
                <div className="text-xs font-medium text-gray-500 mb-1">
                  Investment Return
                </div>
                <div
                  className={`text-2xl font-bold tracking-tight tabular-nums ${signClass(headline)}`}
                >
                  {formatSignedPercent(headline)}
                  {headline !== null && (
                    <span className="text-xs font-normal text-gray-500 ml-1">
                      {xirr === null
                        ? "TWR"
                        : isAnnualised
                          ? "/ yr"
                          : "cumulative"}
                    </span>
                  )}
                </div>
                <div className="text-xs tabular-nums text-gray-500 mt-0.5">
                  {xirr !== null && `TWR ${formatSignedPercent(stats.twr)} · `}
                  {`${sym}1,000 → ${stats.growthOf1000 === null ? NO_FIGURE : `${sym}${stats.growthOf1000.toLocaleString(undefined, { maximumFractionDigits: 0 })}`}`}
                </div>
              </div>

              {/* Total Value */}
              <div className="px-4 py-3 sm:py-0">
                <div className="text-xs font-medium text-gray-500 mb-1">
                  Total Value
                </div>
                <div className="text-2xl font-bold tracking-tight tabular-nums text-gray-900">
                  {knownCompact(stats.marketValue)}
                </div>
                <div
                  className="text-xs tabular-nums text-gray-500 mt-0.5"
                  title={`Lifetime contributed: ${formatKnown(stats.lifetimeContributed, fmtFull)}`}
                >
                  {knownCompact(stats.contributed)} contributed (period)
                </div>
              </div>

              {/* How the value moved in the period, less the money put in */}
              <div className="px-4 py-3 sm:py-0">
                <div className="text-xs font-medium text-gray-500 mb-1">
                  {VALUE_CHANGE_LESS_CONTRIBUTIONS}
                </div>
                <div
                  className={`text-2xl font-bold tracking-tight tabular-nums ${gainLossClass(stats.gain)}`}
                >
                  {stats.gain !== null && stats.gain >= 0 ? "+" : ""}
                  {knownCompact(stats.gain)}
                </div>
                <div className="text-xs tabular-nums text-gray-500 mt-0.5">
                  {stats.lifetimeContributed !== 0
                    ? `${percentOfCost(stats.gain, stats.lifetimeContributed)} of contributions`
                    : "\u00A0"}
                </div>
              </div>
            </div>

            {/* Chart */}
            <GainAreaChart
              label={VALUE_CHANGE_LESS_CONTRIBUTIONS}
              data={series}
              gradientId="wealthGainFill"
              formatTick={fmtCompact}
              formatTooltipValue={fmtFull}
            />
          </>
        )}
      </>
    </WealthSection>
  )
}

export default WealthPerformanceChart
