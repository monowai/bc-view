import React, { useMemo, useState } from "react"
import { withPageAuthRequired } from "@auth0/nextjs-auth0/client"
import Head from "next/head"
import Link from "next/link"
import useSwr from "swr"
import {
  portfoliosKey,
  simpleFetcher,
  ccyKey,
  holdingKey,
} from "@utils/api/fetchHelper"
import { Portfolio, Currency, HoldingContract } from "types/beancounter"
import {
  useAssetBreakdown,
  useFiProjectionSimple,
} from "@components/features/independence"
import ShareInviteDialog from "@components/features/portfolios/ShareInviteDialog"
import { errorOut } from "@components/errors/ErrorOut"
import { useDisplayCurrency } from "@hooks/useDisplayCurrency"
import { unlinkedPlanChoice } from "@lib/independence/journeyPhases"
import { usePrimaryPlan } from "@components/features/independence/usePrimaryPlan"
import { useJourneyProjection } from "@components/features/wealth/useJourneyProjection"
import WealthHeroSection from "@components/features/wealth/WealthHeroSection"
import IndependenceMetrics from "@components/features/wealth/IndependenceMetrics"
import NoPlanInvitation from "@components/features/wealth/NoPlanInvitation"
import SpendLogDialog from "@components/features/wealth/SpendLogDialog"
import AssetAllocationCharts from "@components/features/wealth/AssetAllocationCharts"
import PortfolioDetailsTable from "@components/features/wealth/PortfolioDetailsTable"
import QuickActionCards from "@components/features/wealth/QuickActionCards"
import PayslipModal from "@components/features/independence/PayslipModal"
import WealthPerformanceChart from "@components/features/wealth/WealthPerformanceChart"
import { useNetWorth } from "@components/features/wealth/useNetWorth"
import { useWealthHoldings } from "@components/features/wealth/useWealthHoldings"
import {
  EMPTY_WEALTH_SUMMARY,
  toWealthSummary,
} from "@lib/wealth/wealthSummary"
import { portfolioCurrencyCodes } from "@lib/wealth/displayCurrency"
import { useUserPreferences } from "@contexts/UserPreferencesContext"
import { deriveZenModeFromPreferences } from "@lib/user/zenMode"
import { investmentsMonthlyKey } from "@utils/api/client/trns"
import { NEW_PORTFOLIO_PATH } from "@lib/portfolio/newPortfolioPath"

type SortConfig = {
  key: string | null
  direction: "asc" | "desc"
}

/** Holds the page's shape while the server headline loads. */
function WealthSkeleton(): React.ReactElement {
  return (
    <div
      data-testid="loading"
      aria-busy="true"
      className="min-h-screen animate-pulse py-6"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-4 rounded-lg border border-gray-200 bg-white p-6">
          <div className="h-4 w-24 rounded bg-gray-200"></div>
          <div className="mt-3 h-12 w-72 rounded bg-gray-200"></div>
          <div className="mt-5 h-2 rounded-full bg-gray-100"></div>
        </div>
        {[0, 1, 2].map((row) => (
          <div
            key={row}
            className="mb-4 h-14 rounded-lg border border-gray-200 bg-white"
          ></div>
        ))}
      </div>
    </div>
  )
}

function WealthDashboard({
  onLogSpend,
}: {
  onLogSpend: () => void
}): React.ReactElement {
  const { preferences } = useUserPreferences()
  const [sortConfig, setSortConfig] = useState<SortConfig>({
    key: "value",
    direction: "desc",
  })

  const [showShareDialog, setShowShareDialog] = useState(false)
  const [payslipOpen, setPayslipOpen] = useState(false)

  // Collapsible sections state - all collapsed by default
  const [collapsedSections, setCollapsedSections] = useState<
    Record<string, boolean>
  >({
    performance: true,
    independence: true,
    charts: true,
    portfolioDetails: true,
  })
  const toggleSection = (section: string): void => {
    setCollapsedSections((prev) => ({
      ...prev,
      [section]: !prev[section],
    }))
  }

  // Fetch portfolios
  const {
    data: portfolioData,
    error: portfolioError,
    isLoading: portfolioLoading,
  } = useSwr(portfoliosKey, simpleFetcher(portfoliosKey))

  // Fetch aggregated holdings for the independence projection
  // Use SWR caching to persist across refreshes
  const holdingKeyUrl = holdingKey("aggregated", "today")
  const { data: holdingsResponse, isLoading: holdingsLoading } = useSwr<{
    data: HoldingContract
  }>(holdingKeyUrl, simpleFetcher(holdingKeyUrl), {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 60000, // Cache for 60 seconds
  })
  const holdingsData = holdingsResponse?.data

  // Fetch currencies
  const { data: currencyData } = useSwr<{ data: Currency[] }>(
    ccyKey,
    simpleFetcher(ccyKey),
  )

  // The phase plan and the journey it belongs to, resolved together.
  const {
    primaryPlan,
    journey,
    journeysLoading,
    resolved: primaryPlanResolved,
  } = usePrimaryPlan()

  const currencies = useMemo(
    () => currencyData?.data || [],
    [currencyData?.data],
  )
  const portfolios: Portfolio[] = useMemo(
    () => portfolioData?.data || [],
    [portfolioData?.data],
  )
  const zenMode = deriveZenModeFromPreferences(portfolios.length, preferences)

  const sourceCurrencyCodes = useMemo(
    () => portfolioCurrencyCodes(portfolios),
    [portfolios],
  )
  const { displayCurrency, setDisplayCurrency } = useDisplayCurrency(
    currencies,
    sourceCurrencyCodes,
  )

  // Fetch investment over the rolling 30-day window (depends on display currency)
  const monthlyInvestmentUrl = displayCurrency
    ? investmentsMonthlyKey(displayCurrency.code)
    : null
  const { data: monthlyInvestmentData } = useSwr<{
    startDate: string
    endDate: string
    totalInvested: number
    currency?: string
  }>(
    monthlyInvestmentUrl,
    monthlyInvestmentUrl ? simpleFetcher(monthlyInvestmentUrl) : null,
  )

  // Handle sorting
  const handleSort = (key: string): void => {
    setSortConfig((prev) => {
      if (prev.key === key) {
        return { key, direction: prev.direction === "asc" ? "desc" : "asc" }
      }
      return { key, direction: key === "code" ? "asc" : "desc" }
    })
  }

  // The headline is svc-position's, in the display currency. Standalone
  // composites (a config-only CPF) and the healthcare reserve are already
  // folded in there; nothing is re-derived from holdings here.
  const {
    netWorth,
    isLoading: netWorthLoading,
    error: netWorthError,
  } = useNetWorth(displayCurrency)
  const summary = useMemo(
    () =>
      netWorth ? toWealthSummary(netWorth, sortConfig) : EMPTY_WEALTH_SUMMARY,
    [netWorth, sortConfig],
  )

  // Closed charts need no holdings, and the page opens without them.
  const { holdings: chartedHoldings, isLoading: chartsLoading } =
    useWealthHoldings(collapsedSections.charts ? null : displayCurrency)

  // Calculate asset breakdown from holdings
  // Only calculate when holdings have finished loading
  const assets = useAssetBreakdown(holdingsLoading ? undefined : holdingsData)

  // Fetch FI projection using shared hook
  // Uses PORTFOLIO currency values (default) for asset breakdown
  const {
    projection: projectionData,
    isLoading: projectionLoading,
    error: projectionError,
  } = useFiProjectionSimple({
    plan: primaryPlan,
    assets,
    neverSellIlliquid: unlinkedPlanChoice(primaryPlan, journey),
  })

  // The independence tiles report on the journey, not on one phase of it.
  const {
    projection: journeyProjection,
    isLoading: journeyProjectionLoading,
    error: journeyProjectionError,
  } = useJourneyProjection(journey, primaryPlan)

  if (portfolioError) {
    return errorOut("Error retrieving portfolios", portfolioError)
  }
  if (netWorthError) {
    return errorOut("Error retrieving net worth", netWorthError)
  }

  // Render the headline once, when the server has it — never a client-side
  // approximation that corrects itself a beat later.
  if (portfolioLoading || !displayCurrency || netWorthLoading) {
    return <WealthSkeleton />
  }

  // A config-only composite (e.g. a CPF with no portfolio trn) still counts
  // as wealth, so the empty state keys off the server total, not the list.
  if (portfolios.length === 0 && summary.totalValue === 0) {
    return (
      <>
        <Head>
          <title>Net Worth | Holdsworth</title>
        </Head>
        <div className="min-h-screen py-6">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            {/* Hero banner */}
            <div className="rounded-lg border border-gray-200 bg-white p-8 text-center mb-4">
              <h1 className="text-2xl font-semibold tracking-tight text-gray-900 mb-2">
                Net Worth
              </h1>
              <p className="text-gray-600">
                {
                  "Add a portfolio to see your net worth across brokerages, assets, and currencies"
                }
              </p>
            </div>

            {/* Setup prompt cards */}
            <div className="max-w-2xl mx-auto">
              <div className="bg-white rounded-lg border border-gray-200 p-8">
                <h2 className="text-xl font-semibold text-gray-900 mb-2 text-center">
                  {"Let's Get You Started"}
                </h2>
                <p className="text-gray-600 mb-6 text-center">
                  {"No portfolios yet"}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <Link
                    href="/onboarding"
                    className="border border-gray-200 rounded-lg p-5 text-center hover:border-wealth-200 transition-colors"
                  >
                    <div className="w-12 h-12 bg-wealth-100 rounded-full flex items-center justify-center mx-auto mb-3">
                      <i className="fas fa-rocket text-xl text-wealth-500"></i>
                    </div>
                    <h3 className="font-semibold text-gray-900 mb-1">
                      {"Start Setup"}
                    </h3>
                    <p className="text-gray-500 text-sm">
                      {"Guided setup for bank accounts, property, and pensions"}
                    </p>
                  </Link>
                  <Link
                    href={NEW_PORTFOLIO_PATH}
                    className="border border-gray-200 rounded-lg p-5 text-center hover:border-wealth-200 transition-colors"
                  >
                    <div className="w-12 h-12 bg-wealth-100 rounded-full flex items-center justify-center mx-auto mb-3">
                      <i className="fas fa-plus text-xl text-wealth-500"></i>
                    </div>
                    <h3 className="font-semibold text-gray-900 mb-1">
                      {"Add"}
                    </h3>
                    <p className="text-gray-500 text-sm">
                      {"Create a portfolio directly with full control"}
                    </p>
                  </Link>
                  {/* Independence belongs on the "getting started" card:
                      it is the reason for the portfolios, and the nav menu
                      was the only way in. */}
                  <Link
                    href="/independence"
                    className="border border-gray-200 rounded-lg p-5 text-center hover:border-independence-200 transition-colors"
                  >
                    <div className="w-12 h-12 bg-independence-100 rounded-full flex items-center justify-center mx-auto mb-3">
                      <i className="fas fa-compass text-xl text-independence-700"></i>
                    </div>
                    <h3 className="font-semibold text-gray-900 mb-1">
                      {"Plan your independence"}
                    </h3>
                    <p className="text-gray-500 text-sm">
                      {"Map out when work becomes optional."}
                    </p>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </>
    )
  }

  return (
    <>
      <Head>
        <title>Net Worth | Holdsworth</title>
      </Head>

      <div className="min-h-screen py-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Hero — Net Worth */}
          <WealthHeroSection
            summary={summary}
            displayCurrency={displayCurrency}
            currencies={currencies}
            portfolios={portfolios}
            onCurrencyChange={setDisplayCurrency}
            onShareClick={() => setShowShareDialog(true)}
          />

          {/* Asset Allocation — surfaced above Independence metrics */}
          <AssetAllocationCharts
            summary={summary}
            holdings={chartedHoldings}
            isLoading={chartsLoading}
            displayCurrency={displayCurrency}
            collapsed={collapsedSections.charts}
            onToggle={() => toggleSection("charts")}
          />

          {/* Independence Metrics - shown if user has an independence plan */}
          {primaryPlan && (
            <IndependenceMetrics
              primaryPlan={primaryPlan}
              projectionData={projectionData}
              projectionLoading={projectionLoading}
              journey={journey}
              journeyProjection={journeyProjection}
              journeyProjectionLoading={
                journeysLoading || journeyProjectionLoading
              }
              projectionError={projectionError}
              journeyProjectionError={journeyProjectionError}
              monthlyInvestmentData={monthlyInvestmentData}
              displayCurrency={displayCurrency}
              collapsed={collapsedSections.independence}
              onToggle={() => toggleSection("independence")}
              onLogSpend={onLogSpend}
            />
          )}

          {/* ...and a door to build one when there is none. The slot used to
              collapse to nothing, which reads as "independence isn't part of
              this product". Only once we know there is no plan — while the
              journeys or their phases are still loading, "none" is not yet
              true and the CTA would flash under a plan that does exist. */}
          {!primaryPlan && primaryPlanResolved && (
            <NoPlanInvitation onLogSpend={onLogSpend} />
          )}

          {/* Wealth Performance */}
          {preferences?.enableTwr && (
            <WealthPerformanceChart
              portfolios={portfolios}
              displayCurrency={displayCurrency}
              collapsed={collapsedSections.performance}
              onToggle={() => toggleSection("performance")}
            />
          )}

          {/* Portfolio Details Table — hidden in zen mode (a single
              portfolio is a one-row table with nothing to compare). */}
          {!zenMode && (
            <PortfolioDetailsTable
              summary={summary}
              sortConfig={sortConfig}
              onSort={handleSort}
              displayCurrency={displayCurrency}
              collapsed={collapsedSections.portfolioDetails}
              onToggle={() => toggleSection("portfolioDetails")}
            />
          )}

          {/* Quick Actions */}
          <QuickActionCards
            zenMode={zenMode}
            onPayslip={() => setPayslipOpen(true)}
          />
          <PayslipModal
            modalOpen={payslipOpen}
            onClose={() => setPayslipOpen(false)}
          />
        </div>
      </div>

      {showShareDialog && (
        <ShareInviteDialog
          portfolios={portfolios}
          onClose={() => setShowShareDialog(false)}
          onSuccess={() => setShowShareDialog(false)}
        />
      )}
    </>
  )
}

/**
 * The dashboard gives way to its skeleton while figures are fetched again, as they are when the
 * spend log makes a portfolio. The log sits beside it, so that what is being entered is kept.
 */
function WealthPage(): React.ReactElement {
  const [showSpend, setShowSpend] = useState(false)
  return (
    <>
      <WealthDashboard onLogSpend={() => setShowSpend(true)} />
      {showSpend && <SpendLogDialog onClose={() => setShowSpend(false)} />}
    </>
  )
}

export default withPageAuthRequired(WealthPage)
