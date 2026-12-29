import type { NetWorth } from "types/beancounter"
import type { TodayChange, WealthSummary } from "@lib/wealth/liquidityGroups"
import { compareKnown } from "@lib/known"

export type SortConfig = {
  key: string | null
  direction: "asc" | "desc"
}

type PortfolioRow = WealthSummary["portfolioBreakdown"][number]

/** A frozen empty row set, typed as the mutable array its consumers expect. */
function noRows<T>(): T[] {
  return Object.freeze([]) as unknown as T[]
}

/**
 * What a view renders once loading has settled with nothing in scope. Shared
 * by every consumer, so frozen (arrays included) — an in-place sort or push
 * would otherwise leak across renders and components.
 */
const emptyWealthSummary: WealthSummary = {
  totalValue: 0,
  totalGainOnDay: 0,
  flowsOnDay: 0,
  flowsInOnDay: 0,
  flowsOutOnDay: 0,
  portfolioCount: 0,
  healthcareReserve: 0,
  standaloneCompositeValue: 0,
  classificationBreakdown: noRows(),
  portfolioBreakdown: noRows(),
}
export const EMPTY_WEALTH_SUMMARY: WealthSummary =
  Object.freeze(emptyWealthSummary)

/**
 * Orders the portfolio rows for the details table. Lifted unchanged from the
 * old client-side summary hook; the only thing the browser still decides.
 */
function comparePortfolioRows(
  sortConfig: SortConfig,
): (a: PortfolioRow, b: PortfolioRow) => number {
  return (a, b) => {
    if (!sortConfig.key) return 0
    let aVal: string | number | null
    let bVal: string | number | null
    switch (sortConfig.key) {
      case "code":
        aVal = a.code.toLowerCase()
        bVal = b.code.toLowerCase()
        break
      case "value":
        aVal = a.value
        bVal = b.value
        break
      case "percentage":
        aVal = a.percentage
        bVal = b.percentage
        break
      case "irr":
        aVal = a.irr
        bVal = b.irr
        break
      default:
        return 0
    }
    if (typeof aVal === "string" && typeof bVal === "string") {
      const result = aVal.localeCompare(bVal)
      return sortConfig.direction === "asc" ? result : -result
    }
    return compareKnown(
      aVal as number | null,
      bVal as number | null,
      sortConfig.direction,
    )
  }
}

/** Today's move of the total, with flows an older svc-position omits as none. */
export function toTodayChange({
  totalValue,
  gainOnDay,
  gainOnDayValue,
  gainOnDayPercent,
  flowsOnDay = 0,
  flowsInOnDay = 0,
  flowsOutOnDay = 0,
  leftOut,
}: NetWorth): TodayChange {
  return {
    totalValue,
    totalGainOnDay: gainOnDay,
    gainOnDayPercent:
      gainOnDayValue === undefined ? undefined : gainOnDayPercent,
    flowsOnDay,
    flowsInOnDay,
    flowsOutOnDay,
    leftOut,
  }
}

/**
 * Adapts svc-position's net-worth payload to the `WealthSummary` shape the
 * wealth components render. Pure field mapping plus the table sort — every
 * number is the server's.
 */
export function toWealthSummary(
  netWorth: NetWorth,
  sortConfig: SortConfig,
): WealthSummary {
  const portfolioBreakdown = netWorth.portfolios
    .map((p) => ({
      code: p.code,
      name: p.name,
      value: p.value,
      percentage: p.percentage,
      irr: p.irr,
      leftOut: p.leftOut,
    }))
    .sort(comparePortfolioRows(sortConfig))

  return {
    ...toTodayChange(netWorth),
    portfolioCount: netWorth.portfolioCount,
    healthcareReserve: netWorth.healthcareReserve,
    standaloneCompositeValue: netWorth.standaloneCompositeValue,
    classificationBreakdown: netWorth.classificationBreakdown,
    portfolioBreakdown,
  }
}
