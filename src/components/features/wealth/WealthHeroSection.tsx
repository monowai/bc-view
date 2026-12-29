import React from "react"
import Link from "next/link"
import { Currency, Portfolio } from "types/beancounter"
import LeftOutNote from "@components/ui/LeftOutNote"
import { FormatValue } from "@components/ui/MoneyUtils"
import { useUserPreferences } from "@contexts/UserPreferencesContext"
import {
  deriveZenModeFromPreferences,
  zenSolePortfolio,
} from "@lib/user/zenMode"
import { netWorthHoldingsHref } from "@lib/holdings/aggregatedPath"
import {
  WealthSummary,
  barShare,
  knownShares,
  liquidityColor,
} from "@lib/wealth/liquidityGroups"
import { formatPercentValue } from "@lib/formatters"
import { valueLeftOut } from "@lib/leftOut"
import NetWorthToday from "./NetWorthToday"
import OutsideAccountsNote from "./OutsideAccountsNote"

interface WealthHeroSectionProps {
  summary: WealthSummary
  displayCurrency: Currency | null
  currencies: Currency[]
  portfolios: Portfolio[]
  onCurrencyChange: (currency: Currency) => void
  onShareClick: () => void
}

const SHORTCUT_CLS =
  "flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-wealth-500"

const WealthHeroSection: React.FC<WealthHeroSectionProps> = ({
  summary,
  displayCurrency,
  currencies,
  portfolios,
  onCurrencyChange,
  onShareClick,
}) => {
  const { preferences } = useUserPreferences()

  // Zen mode (single portfolio): the portfolio list is noise — there's
  // nothing to compare or navigate to. Hide the entry point only; the
  // /portfolios route stays reachable.
  const zenMode = deriveZenModeFromPreferences(portfolios.length, preferences)

  // Net worth is the sum across every contributing portfolio. Clicking it
  // drills in to the holdings that add up to it; the target does not follow
  // the zen flag.
  const aggregateHref = netWorthHoldingsHref(portfolios)
  // Zen mode has no Portfolios entry point, and a bare figure does not read as
  // a link, so the sole portfolio's holdings get a named shortcut and the
  // figure a drill-down chevron.
  const zenHoldings = zenSolePortfolio(portfolios, preferences) !== null

  return (
    <section className="mb-4 rounded-lg border border-gray-200 bg-white px-5 py-5 sm:px-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-sm font-medium text-gray-500">Net Worth</h1>
        <nav
          aria-label={"Wealth shortcuts"}
          className="flex items-center gap-1"
        >
          {/* Portfolios list — hidden in zen mode (a single portfolio has no
              list to browse). Route stays reachable directly. */}
          {zenHoldings && (
            <Link href={aggregateHref} className={SHORTCUT_CLS}>
              <i
                aria-hidden="true"
                className="fas fa-table-list text-sm text-wealth-500"
              ></i>
              <span>Holdings</span>
            </Link>
          )}
          {!zenMode && (
            <Link
              href="/portfolios"
              className={SHORTCUT_CLS}
              title="Portfolios"
            >
              <i className="fas fa-chart-pie text-sm text-wealth-500"></i>
              <span className="hidden sm:inline">Portfolios</span>
            </Link>
          )}
          <Link
            href="/rebalance/wizard"
            className={SHORTCUT_CLS}
            title="Strategy"
          >
            <i className="fas fa-chess text-sm text-invest-500"></i>
            <span className="hidden sm:inline">Strategy</span>
          </Link>
          <Link
            href="/independence"
            className={SHORTCUT_CLS}
            title="Independence"
          >
            <i className="fas fa-umbrella-beach text-sm text-independence-700"></i>
            <span className="hidden sm:inline">Independence</span>
          </Link>
          {portfolios.length > 0 && (
            <button
              type="button"
              onClick={onShareClick}
              className={SHORTCUT_CLS}
              title={"Share Portfolios"}
            >
              <i className="fas fa-share-alt text-sm text-gray-400"></i>
              <span className="hidden sm:inline">{"Share"}</span>
            </button>
          )}
        </nav>
      </div>

      {/* Total value + currency selector */}
      <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <Link
          href={aggregateHref}
          title="View all holdings contributing to your net worth"
          className="group inline-flex items-center rounded text-4xl font-bold tracking-tight tabular-nums text-gray-900 transition-colors hover:text-wealth-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-wealth-500 sm:text-5xl"
        >
          <FormatValue
            symbol={displayCurrency?.symbol}
            value={summary.totalValue}
            scale={0}
          />
          {zenHoldings && (
            <>
              <span className="sr-only">, view holdings</span>
              <i
                aria-hidden="true"
                className="fas fa-chevron-right ml-3 text-xl text-gray-500 transition-transform group-hover:translate-x-0.5 group-hover:text-wealth-600 sm:text-2xl"
              ></i>
            </>
          )}
        </Link>
        {currencies.length > 0 && displayCurrency && (
          <select
            value={displayCurrency.code}
            onChange={(e) => {
              const selected = currencies.find((c) => c.code === e.target.value)
              if (selected) onCurrencyChange(selected)
            }}
            aria-label={"Display Currency"}
            className="cursor-pointer rounded-md border border-gray-200 bg-white px-2 py-1 text-sm font-medium text-gray-700 focus:outline-none focus:ring-2 focus:ring-wealth-500"
          >
            {currencies.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code}
              </option>
            ))}
          </select>
        )}
        <LeftOutNote leftOut={valueLeftOut(summary.leftOut)} />
      </div>
      <NetWorthToday change={summary} symbol={displayCurrency?.symbol ?? ""} />
      {summary.healthcareReserve !== 0 && (
        <p
          className="mt-1 text-sm text-gray-500"
          title="CPF MA / Medisave is a statutory healthcare reserve — counted in Net Worth, but not freely spendable."
        >
          Includes Healthcare Reserve{" "}
          <span className="font-semibold tabular-nums text-gray-900">
            <FormatValue
              symbol={displayCurrency?.symbol}
              value={summary.healthcareReserve}
              scale={0}
            />
          </span>
        </p>
      )}

      {summary.classificationBreakdown.length > 0 && (
        <div className="mt-4">
          <div className="mb-2 flex h-2 gap-px overflow-hidden rounded-full bg-gray-100">
            {knownShares(summary.classificationBreakdown).map((item) => (
              <div
                key={item.classification}
                style={{
                  width: `${barShare(item.percentage)}%`,
                  backgroundColor: liquidityColor(item.classification),
                }}
                title={`${item.classification}: ${item.percentage.toFixed(1)}%`}
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            {summary.classificationBreakdown.map((item) => (
              <div
                key={item.classification}
                className="flex items-center gap-1.5 text-sm"
              >
                <div
                  className="h-2 w-2 rounded-full"
                  style={{
                    backgroundColor: liquidityColor(item.classification),
                  }}
                />
                <span className="text-gray-600">{item.classification}</span>
                <span className="font-semibold tabular-nums text-gray-900">
                  {formatPercentValue(item.percentage)}
                </span>
              </div>
            ))}
          </div>
          <OutsideAccountsNote
            value={summary.standaloneCompositeValue}
            symbol={displayCurrency?.symbol}
            where="bar"
            className="mt-2"
          />
        </div>
      )}
    </section>
  )
}

export default WealthHeroSection
