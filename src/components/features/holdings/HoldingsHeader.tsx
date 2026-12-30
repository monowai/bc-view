import React from "react"
import { Holdings, Portfolio } from "types/beancounter"
import SummaryHeader, {
  SummaryHeaderMobile,
  SummaryRow,
  SummaryRowMobile,
} from "./Summary"
import { ViewMode } from "./ViewToggle"
import { useDisplayCurrencyConversion } from "@lib/hooks/useDisplayCurrencyConversion"

interface HoldingsHeaderProps {
  portfolio: Portfolio
  holdings: Holdings
  viewMode: ViewMode
  onViewModeChange: (mode: ViewMode) => void
  /** If true, only renders mobile header (used in summary view) */
  mobileOnly?: boolean
  /** If true, display "Aggregated" instead of portfolio name (for aggregated holdings) */
  isAggregated?: boolean
  /** The user's portfolios, offered as a switcher in the header */
  portfolios?: Portfolio[]
}

/**
 * Shared header component for holdings pages.
 * Renders the appropriate header layout based on screen size and view mode.
 *
 * In chart view, summary totals are hidden since the PerformanceChart
 * displays its own metrics (TWR, portfolio value, value less contributions).
 */
const HoldingsHeader: React.FC<HoldingsHeaderProps> = ({
  portfolio,
  holdings,
  viewMode,
  onViewModeChange,
  mobileOnly = false,
  isAggregated = false,
  portfolios,
}) => {
  const { convertTotals } = useDisplayCurrencyConversion({
    sourceCurrency: holdings.currency,
    portfolio,
  })
  const totals = convertTotals(holdings.totals)
  const portfolioSummary = { totals, currency: totals.currency }

  const hideSummaryTotals = mobileOnly || viewMode === "chart"

  return (
    <div>
      <SummaryHeaderMobile
        portfolio={portfolio}
        portfolioSummary={portfolioSummary}
        viewMode={viewMode}
        onViewModeChange={onViewModeChange}
        isAggregated={isAggregated}
        portfolios={portfolios}
        showOnDesktop={hideSummaryTotals}
      />
      {!hideSummaryTotals && (
        <>
          <SummaryRowMobile {...portfolioSummary} />
          <table className="min-w-full bg-white">
            <SummaryHeader
              portfolio={portfolio}
              portfolioSummary={portfolioSummary}
              isAggregated={isAggregated}
              portfolios={portfolios}
            />
            <SummaryRow />
          </table>
        </>
      )}
    </div>
  )
}

export default HoldingsHeader
