import React, { useState, useMemo, useCallback } from "react"
import useSwr, { useSWRConfig } from "swr"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { Asset, PerformanceResponse } from "types/beancounter"
import {
  Line,
  LineChart,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts"
import {
  TIME_RANGES,
  CHART_COLORS,
  ACTIVE_DOT,
  DATE_AXIS_PROPS,
  TOOLTIP_STYLE,
  VALUE_AXIS_PROPS,
  formatFull as formatFullShared,
  formatTooltipDate,
  percentOfCost,
  referenceLineProps,
} from "@lib/chart/performanceConstants"
import {
  formatCompactSymbol,
  formatKnown,
  formatSignedPercent,
  gainLossClass,
  NO_FIGURE,
  signClass,
} from "@lib/formatters"
import { namedOnly } from "@lib/leftOut"
import { lessKnown, percentOf, timesKnown } from "@lib/known"
import { usePrivacyMode } from "@hooks/usePrivacyMode"
import Alert from "@components/ui/Alert"
import LeftOutNote from "@components/ui/LeftOutNote"
import NoGrowth, { hasNoGrowth } from "@components/features/holdings/NoGrowth"
import { useUserPreferences } from "@contexts/UserPreferencesContext"
import { marketAssetsKey } from "@utils/api/client/assets"
import {
  benchmarkPerformanceKey,
  performanceKey,
  resetPerformanceCache,
} from "@utils/api/client/holdings"
import { backfillPrices } from "@utils/api/client/prices"
import GainAreaChart from "./GainAreaChart"
import TabBar, { type TabItem } from "@components/ui/TabBar"

/**
 * What is there now less the money put in. Not the "Net Gain" of the header,
 * which svc-position adds up from the holdings.
 */
const VALUE_LESS_CONTRIBUTIONS = "Value less contributions"

type ChartTab = "gain" | "benchmark" | "guide"

const CHART_TABS: readonly TabItem<ChartTab>[] = [
  { id: "gain", label: VALUE_LESS_CONTRIBUTIONS },
  { id: "benchmark", label: "vs Benchmark" },
  { id: "guide", label: "Guide" },
]

interface AssetUpdateResponse {
  data: Record<string, Asset>
}

interface PerformanceChartProps {
  portfolioCode: string
  currencySymbol?: string
}

const HIDDEN = "****"

/** Icon button for a slow action: its icon, then a spinner, then a tick. */
const ChartActionButton: React.FC<{
  label: string
  onClick: () => void
  busy: boolean
  done: boolean
  /** The idle icon's paths. */
  children: React.ReactNode
}> = ({ label, onClick, busy, done, children }) => (
  <button
    onClick={onClick}
    disabled={busy}
    title={label}
    aria-label={label}
    className="p-1.5 rounded text-gray-500 hover:text-gray-600 hover:bg-gray-100 transition-colors disabled:opacity-50"
  >
    {busy ? (
      <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
        <circle
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          strokeWidth="3"
          className="opacity-25"
        />
        <path
          d="M4 12a8 8 0 018-8"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
    ) : done ? (
      <svg
        className="w-3.5 h-3.5 text-gain"
        viewBox="0 0 20 20"
        fill="currentColor"
      >
        <path
          fillRule="evenodd"
          d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
          clipRule="evenodd"
        />
      </svg>
    ) : (
      <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
        {children}
      </svg>
    )}
  </button>
)

const PerformanceChart: React.FC<PerformanceChartProps> = ({
  portfolioCode,
  currencySymbol = "$",
}) => {
  const [months, setMonths] = useState(12)
  const [activeChart, setActiveChart] = useState<ChartTab>("gain")
  const [selectedIndexId, setSelectedIndexId] = useState<string>("")
  const [resetState, setResetState] = useState<"idle" | "resetting" | "done">(
    "idle",
  )
  const [backfillState, setBackfillState] = useState<
    "idle" | "loading" | "done"
  >("idle")
  const [backfillSummary, setBackfillSummary] = useState("")
  const { hideValues } = usePrivacyMode()
  const { preferences } = useUserPreferences()
  const { mutate } = useSWRConfig()

  const apiUrl = performanceKey(portfolioCode, months)
  const { data, isLoading, error } = useSwr<PerformanceResponse>(
    apiUrl,
    simpleFetcher(apiUrl),
  )

  // Lazy: only fetch index list when benchmark tab is active
  const indexListUrl =
    activeChart === "benchmark" ? marketAssetsKey("INDEX") : null
  const { data: indexListData } = useSwr<AssetUpdateResponse>(
    indexListUrl,
    indexListUrl ? simpleFetcher(indexListUrl) : null,
  )

  // Lazy: only fetch benchmark series once an index is picked
  const benchmarkUrl =
    activeChart === "benchmark" && selectedIndexId
      ? benchmarkPerformanceKey(portfolioCode, selectedIndexId, months)
      : null
  const { data: benchmarkData, isLoading: benchmarkLoading } =
    useSwr<PerformanceResponse>(
      benchmarkUrl,
      benchmarkUrl ? simpleFetcher(benchmarkUrl) : null,
    )

  const handleResetCache = useCallback(async () => {
    setResetState("resetting")
    try {
      await resetPerformanceCache(portfolioCode)
      await mutate(apiUrl)
      setResetState("done")
      setTimeout(() => setResetState("idle"), 1500)
    } catch {
      setResetState("idle")
    }
  }, [portfolioCode, apiUrl, mutate])

  const handleBackfill = useCallback(async () => {
    setBackfillState("loading")
    try {
      const res = await backfillPrices(portfolioCode)
      const result = await res.json()
      await mutate(apiUrl)
      setBackfillState("done")
      if (result.status === "ok") {
        setBackfillSummary(
          `${result.datesProcessed} dates, ${result.assetsProcessed} assets`,
        )
      }
      setTimeout(() => {
        setBackfillState("idle")
        setBackfillSummary("")
      }, 3000)
    } catch {
      setBackfillState("idle")
    }
  }, [portfolioCode, apiUrl, mutate])

  const series = useMemo(() => data?.data?.series || [], [data?.data?.series])

  const indexOptions = useMemo(() => {
    const map = indexListData?.data
    if (!map) return [] as Asset[]
    return Object.values(map)
  }, [indexListData])

  // Merge portfolio + benchmark series by date for the comparison chart.
  // Portfolio series is rebased here too (Growth-of-1000 already supplied by API).
  const benchmarkChartData = useMemo(() => {
    if (series.length === 0) return []
    const benchmarkSeries = benchmarkData?.data?.series || []
    const benchmarkByDate = new Map(
      benchmarkSeries.map((p) => [p.date, p.growthOf1000]),
    )
    return series.map((p) => ({
      date: p.date,
      portfolio: p.growthOf1000,
      benchmark: benchmarkByDate.get(p.date) ?? null,
    }))
  }, [series, benchmarkData?.data?.series])

  const selectedIndexName = useMemo(() => {
    if (!selectedIndexId) return ""
    return (
      indexOptions.find((a) => a.id === selectedIndexId)?.name ||
      selectedIndexId
    )
  }, [selectedIndexId, indexOptions])
  const firstTradeDate = data?.data?.firstTradeDate
  const currency = data?.data?.currency
  const sym = currency?.symbol || currencySymbol

  // Determine if the selected range extends before the portfolio's first trade
  const dataCoverageInfo = useMemo(() => {
    if (!firstTradeDate) return null
    const now = new Date()
    const rangeStart = new Date(now)
    rangeStart.setMonth(rangeStart.getMonth() - months)
    const firstDate = new Date(firstTradeDate)
    if (firstDate <= rangeStart) return null
    // Calculate months of actual data
    const diffMs = now.getTime() - firstDate.getTime()
    const diffMonths = Math.round(diffMs / (1000 * 60 * 60 * 24 * 30.44))
    return { firstTradeDate, months: diffMonths }
  }, [firstTradeDate, months])

  // Compute value less contributions and in-window dividends for each data point
  const gainSeries = useMemo(() => {
    if (series.length === 0) return []
    const baseDividends = series[0].cumulativeDividends
    return series.map((point) => ({
      ...point,
      investmentGain: lessKnown(point.marketValue, point.netContributions),
      windowDividends: lessKnown(point.cumulativeDividends, baseDividends),
    }))
  }, [series])

  // Stats for TWR / Growth of $1,000
  const growthStats = useMemo(() => {
    if (series.length === 0) return null
    const last = series[series.length - 1]
    return { current: last.growthOf1000, returnRate: last.cumulativeReturn }
  }, [series])

  // Stats for value less contributions and dividends
  // Use in-window dividends (last - first) since cumulativeDividends is since inception
  const gainStats = useMemo(() => {
    if (series.length === 0) return null
    const first = series[0]
    const last = series[series.length - 1]
    const gain = lessKnown(last.marketValue, last.netContributions)
    const windowDividends = lessKnown(
      last.cumulativeDividends,
      first.cumulativeDividends,
    )
    return {
      gain,
      marketValue: last.marketValue,
      contributed: last.netContributions,
      windowDividends,
    }
  }, [series])

  const leftOut = data?.data?.leftOut
  const isOutside = hasNoGrowth(series, leftOut)
  const incomeLeftOut = namedOnly(data?.data?.incomeLeftOut)
  const hasDividends = (gainStats?.windowDividends ?? 0) > 0

  // Annualized dividend yield: (windowDividends / marketValue) * (12 / months)
  const dividendYield = useMemo(() => {
    if (!hasDividends || !gainStats) return null
    return timesKnown(
      percentOf(gainStats.windowDividends, gainStats.marketValue),
      12 / months,
    )
  }, [hasDividends, gainStats, months])

  // Format helpers using shared functions with currency symbol
  const formatCompact = (value: number): string =>
    formatCompactSymbol(value, sym, 1)

  const formatFull = (value: number): string => formatFullShared(value, sym)

  const privateCompact = (value: number | null): string =>
    hideValues ? HIDDEN : formatKnown(value, formatCompact)

  if (error) {
    return (
      <Alert variant="error" className="p-6 text-center">
        <div className="text-loss font-medium mb-1">
          Failed to load performance data
        </div>
        <p className="text-sm text-gray-500">
          {error?.message || "Please try again later"}
        </p>
      </Alert>
    )
  }

  if (isLoading) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white">
        <div className="p-4 border-b border-gray-100">
          <div className="flex gap-1.5 mb-4">
            {TIME_RANGES.map((r) => (
              <div
                key={r.label}
                className="h-7 w-10 rounded bg-gray-100 animate-pulse"
              />
            ))}
          </div>
          <div className="grid grid-cols-3 gap-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="space-y-2">
                <div className="h-3 w-20 rounded bg-gray-100 animate-pulse" />
                <div className="h-8 w-28 rounded bg-gray-100 animate-pulse" />
                <div className="h-3 w-24 rounded bg-gray-100 animate-pulse" />
              </div>
            ))}
          </div>
        </div>
        <div className="p-4">
          <div className="h-64 rounded bg-gray-50 animate-pulse" />
        </div>
      </div>
    )
  }

  if (series.length === 0) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-8 text-center">
        <p className="text-gray-500">
          No performance data available for this period
        </p>
      </div>
    )
  }

  return (
    <div className="rounded-lg border border-gray-200 bg-white">
      {/* Time range + stats */}
      <div className="border-b border-gray-100">
        {/* Time range tabs */}
        <div className="flex items-center justify-between px-4 py-2 border-b border-gray-100">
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
          {preferences?.enableTwr && (
            <div className="flex items-center gap-1">
              {backfillSummary && (
                <span className="text-micro text-gray-500 mr-1">
                  {backfillSummary}
                </span>
              )}
              <ChartActionButton
                label="Load historical prices"
                onClick={handleBackfill}
                busy={backfillState === "loading"}
                done={backfillState === "done"}
              >
                <path d="M3 12v3c0 1.657 3.134 3 7 3s7-1.343 7-3v-3c0 1.657-3.134 3-7 3s-7-1.343-7-3z" />
                <path d="M3 7v3c0 1.657 3.134 3 7 3s7-1.343 7-3V7c0 1.657-3.134 3-7 3S3 8.657 3 7z" />
                <path d="M17 5c0 1.657-3.134 3-7 3S3 6.657 3 5s3.134-3 7-3 7 1.343 7 3z" />
              </ChartActionButton>
              <ChartActionButton
                label="Reset performance cache"
                onClick={handleResetCache}
                busy={resetState === "resetting"}
                done={resetState === "done"}
              >
                <path
                  fillRule="evenodd"
                  d="M4 2a1 1 0 011 1v2.101a7.002 7.002 0 0111.601 2.566 1 1 0 11-1.885.666A5.002 5.002 0 005.999 7H9a1 1 0 010 2H4a1 1 0 01-1-1V3a1 1 0 011-1zm.008 9.057a1 1 0 011.276.61A5.002 5.002 0 0014.001 13H11a1 1 0 110-2h5a1 1 0 011 1v5a1 1 0 11-2 0v-2.101a7.002 7.002 0 01-11.601-2.566 1 1 0 01.61-1.276z"
                  clipRule="evenodd"
                />
              </ChartActionButton>
            </div>
          )}
        </div>

        {/* Data coverage info banner */}
        {dataCoverageInfo && (
          <div className="px-4 py-1.5 bg-blue-50 border-b border-blue-100 text-xs text-blue-700">
            Portfolio data starts {dataCoverageInfo.firstTradeDate} (
            {dataCoverageInfo.months} months). Showing available history.
          </div>
        )}

        {!isOutside && (
          <LeftOutNote
            leftOut={leftOut}
            className="block px-6 pt-2 text-sm text-gray-500"
          />
        )}

        {/* Key metrics row */}
        {!isOutside && growthStats && gainStats && (
          <div className="grid grid-cols-2 sm:grid-cols-3 divide-x divide-gray-100 px-2 py-4">
            {/* TWR Return */}
            <div className="px-4">
              <div className="text-micro font-medium text-gray-500 uppercase tracking-wider mb-1">
                TWR Return
              </div>
              <div
                className={`text-2xl font-mono font-bold tracking-tight ${signClass(growthStats.returnRate)}`}
              >
                {formatSignedPercent(growthStats.returnRate)}
              </div>
              <div className="text-xs text-gray-500 font-mono mt-0.5">
                {sym}1,000 &rarr;{" "}
                {growthStats.current === null
                  ? NO_FIGURE
                  : hideValues
                    ? HIDDEN
                    : `${sym}${growthStats.current.toLocaleString(undefined, { maximumFractionDigits: 0 })}`}
              </div>
            </div>

            {/* Portfolio Value — hidden on mobile */}
            <div className="hidden sm:block px-4">
              <div className="text-micro font-medium text-gray-500 uppercase tracking-wider mb-1">
                Portfolio Value
              </div>
              <div className="text-2xl font-mono font-bold tracking-tight text-gray-900">
                {privateCompact(gainStats.marketValue)}
              </div>
              <div className="text-xs text-gray-500 font-mono mt-0.5">
                {privateCompact(gainStats.contributed)} contributed
              </div>
            </div>

            {/* Value less contributions */}
            <div className="px-4">
              <div className="text-micro font-medium text-gray-500 uppercase tracking-wider mb-1">
                {VALUE_LESS_CONTRIBUTIONS}
              </div>
              <div
                className={`text-2xl font-mono font-bold tracking-tight ${gainLossClass(gainStats.gain)}`}
              >
                {gainStats.gain !== null && gainStats.gain >= 0 ? "+" : ""}
                {privateCompact(gainStats.gain)}
              </div>
              <div className="text-xs text-gray-500 font-mono mt-0.5">
                {(hasDividends && dividendYield) || incomeLeftOut.length > 0
                  ? `incl. ${privateCompact(gainStats.windowDividends)} dividends${dividendYield ? ` (${dividendYield.toFixed(2)}% yield)` : ""}`
                  : gainStats.contributed !== 0
                    ? `${percentOfCost(gainStats.gain, gainStats.contributed)} of contributions`
                    : "\u00A0"}
                <LeftOutNote
                  leftOut={incomeLeftOut}
                  className="block font-sans"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Chart tab bar + chart area */}
      {isOutside ? (
        <NoGrowth leftOut={leftOut} />
      ) : (
        <div>
          {/* Chart tabs */}
          <div className="px-4 py-2 border-b border-gray-100">
            <TabBar<ChartTab>
              label="Performance charts"
              size="sm"
              active={activeChart}
              onChange={setActiveChart}
              tabs={CHART_TABS}
            />
          </div>

          {/* Chart / Guide area */}
          <div className="p-4">
            {activeChart === "benchmark" ? (
              <div>
                <div className="flex items-center gap-3 mb-3">
                  <label
                    htmlFor="benchmark-index"
                    className="text-xs text-gray-500"
                  >
                    Compare against:
                  </label>
                  <select
                    id="benchmark-index"
                    value={selectedIndexId}
                    onChange={(e) => setSelectedIndexId(e.target.value)}
                    className="text-xs border border-gray-200 rounded px-2 py-1 bg-white focus:outline-none focus:ring-2 focus:ring-wealth-500"
                  >
                    <option value="">— Select index —</option>
                    {indexOptions.map((idx) => (
                      <option key={idx.id} value={idx.id}>
                        {idx.code} — {idx.name || idx.code}
                      </option>
                    ))}
                  </select>
                  {selectedIndexId && benchmarkLoading && (
                    <span className="text-micro text-gray-500">loading…</span>
                  )}
                </div>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={benchmarkChartData}>
                      <XAxis {...DATE_AXIS_PROPS} />
                      <YAxis
                        {...VALUE_AXIS_PROPS}
                        tickFormatter={(v: number) => v.toFixed(0)}
                      />
                      <Tooltip
                        contentStyle={TOOLTIP_STYLE}
                        labelFormatter={(label) =>
                          formatTooltipDate(String(label))
                        }
                        formatter={(value, name) => [
                          value == null ? "—" : Number(value).toFixed(2),
                          String(name) === "portfolio"
                            ? "Portfolio"
                            : selectedIndexName || "Benchmark",
                        ]}
                      />
                      <ReferenceLine
                        {...referenceLineProps(1000, "Start (1000)")}
                      />
                      <Legend
                        verticalAlign="top"
                        height={24}
                        iconType="plainline"
                        formatter={(value: string) =>
                          value === "portfolio"
                            ? "Portfolio"
                            : selectedIndexName || "Benchmark"
                        }
                      />
                      <Line
                        type="monotone"
                        dataKey="portfolio"
                        stroke={CHART_COLORS.accent}
                        strokeWidth={2}
                        dot={false}
                        activeDot={ACTIVE_DOT}
                      />
                      <Line
                        type="monotone"
                        dataKey="benchmark"
                        stroke={CHART_COLORS.benchmark}
                        strokeWidth={2}
                        strokeDasharray="4 3"
                        dot={false}
                        connectNulls
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                {!selectedIndexId && (
                  <p className="text-micro text-gray-500 mt-2">
                    Pick an index to overlay its Growth-of-1000 against your
                    portfolio.
                  </p>
                )}
              </div>
            ) : activeChart === "gain" ? (
              <GainAreaChart
                label={VALUE_LESS_CONTRIBUTIONS}
                data={gainSeries}
                gradientId="gainFill"
                formatTick={formatCompact}
                formatTooltipValue={(value) =>
                  hideValues ? HIDDEN : formatFull(value)
                }
              />
            ) : (
              <div
                className="grid gap-4 sm:grid-cols-2 text-xs text-gray-600 leading-relaxed"
                data-testid="performance-guide"
              >
                <div>
                  <h4 className="font-semibold text-gray-800 mb-1">
                    TWR Return (Time-Weighted Return)
                  </h4>
                  <p>
                    Measures how well the portfolio&apos;s investments
                    performed, independent of when you added or withdrew money.
                    It eliminates the effect of cash flow timing, making it
                    ideal for comparing your portfolio against benchmarks or
                    other managers.
                  </p>
                  <p className="mt-1.5 text-gray-500">
                    Growth of {sym}1,000 shows what a hypothetical {sym}1,000
                    invested at the start of the period would be worth today.
                  </p>
                </div>
                <div>
                  <h4 className="font-semibold text-gray-800 mb-1">
                    XIRR (Personal Rate of Return)
                  </h4>
                  <p>
                    Shown per holding in the table as &ldquo;IRR&rdquo;, this is
                    the return a year that accounts for every deposit,
                    withdrawal, and dividend you actually received. Held for
                    less than a year, it is the return so far. Unlike TWR, it
                    reflects <em>your</em> experience&mdash;including the timing
                    and size of your contributions.
                  </p>
                  <p className="mt-1.5 text-gray-500">
                    A positive XIRR means your money grew faster than it would
                    in a zero-interest account; a negative value means it
                    shrank.
                  </p>
                </div>
                <div>
                  <h4 className="font-semibold text-gray-800 mb-1">
                    {VALUE_LESS_CONTRIBUTIONS}
                  </h4>
                  <p>
                    The current market value minus your net contributions (total
                    invested minus any withdrawals). It is not the Net Gain
                    above the holdings, which adds up the gains and income of
                    each holding.
                  </p>
                  <p className="mt-1.5 text-gray-500">
                    The chart above plots this value over time so you can see
                    how it has trended.
                  </p>
                </div>
                <div>
                  <h4 className="font-semibold text-gray-800 mb-1">
                    Contributions &amp; Dividends
                  </h4>
                  <p>
                    <strong>Net contributions</strong> are the total you&apos;ve
                    put in minus anything you&apos;ve taken out.{" "}
                    <strong>Dividends</strong> are cash payments from your
                    holdings and are included in value less contributions. The
                    annualised yield shown is based on dividends received during
                    the selected period.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default PerformanceChart
