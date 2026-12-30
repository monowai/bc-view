import type { LeftOut, Portfolio } from "types/beancounter"

/**
 * Asset-classification keys representing PRIVATE-market real estate —
 * the user's own home and similar non-marketable property. Public
 * RE products (REITs, RE-ETFs) classify as Equity / ETF and stay liquid.
 *
 * Mirrors svc-retire's HOUSING_CATEGORIES (svc-position AllocationService)
 * and NON_SPENDABLE_CATEGORIES (svc-retire CalculationService).
 */
const ILLIQUID_CATEGORY_KEYS = new Set<string>([
  "Property", // REPORT_PROPERTY (svc-position effectiveReportCategory)
  "Real Estate", // raw category name fallback
  "RE", // raw asset category id (AssetCategory.RE)
])

/**
 * Returns false when the portfolio has any PRIVATE+RE exposure.
 *
 * Any non-zero entry under an illiquid category key disqualifies the
 * portfolio from Wealth Performance — illiquid valuations move on
 * appraisal cycles, not market prices, and pollute aggregate TWR even
 * when commingled with marketable assets. Portfolios with no
 * `assetClassification` (legacy / unvalued) are treated as liquid.
 */
export function isLiquidPortfolio(portfolio: Portfolio): boolean {
  const classification = portfolio.assetClassification
  if (!classification) return true
  for (const key of ILLIQUID_CATEGORY_KEYS) {
    const value = classification[key]
    if (value !== undefined && value > 0) return false
  }
  return true
}

/** What today's change line reads: the total and how it moved today. */
export type TodayChange = Pick<
  WealthSummary,
  | "totalValue"
  | "totalGainOnDay"
  | "gainOnDayPercent"
  | "flowsOnDay"
  | "flowsInOnDay"
  | "flowsOutOnDay"
  | "leftOut"
  | "standaloneCompositeValue"
>

export interface WealthSummary {
  // Null wherever nothing of it is known.
  totalValue: number | null
  totalGainOnDay: number | null
  /**
   * totalGainOnDay in percentage points, of the holdings it counts. Absent when
   * svc-position does not say what those are worth.
   */
  gainOnDayPercent?: number | null
  // Today's external cash flows (deposits, income, withdrawals, spending).
  // They move totalValue but not totalGainOnDay, which is market movement only.
  flowsOnDay: number | null
  flowsInOnDay: number | null
  flowsOutOnDay: number | null
  portfolioCount: number
  // Healthcare Reserve (e.g. CPF Medisave Account) — statutory, not
  // spendable wealth. Reported separately so the UI can surface it as a
  // sibling tile rather than rolling it into Net Worth. Already excluded
  // from `totalValue`.
  healthcareReserve: number | null
  // The part of totalValue in accounts that no portfolio holds.
  standaloneCompositeValue: number | null
  // Classification keys come from svc-position: Investment | Cash |
  // Property | Retirement | Other (see LIQUIDITY_COLORS).
  classificationBreakdown: {
    classification: string
    value: number | null
    percentage: number | null
  }[]
  portfolioBreakdown: {
    code: string
    name: string
    value: number | null
    percentage: number | null
    irr: number | null
    leftOut?: LeftOut[]
  }[]
  /** What the totals and changes do not count. */
  leftOut?: LeftOut[]
}

// Color palette for charts
export const COLORS = [
  "#3B82F6", // blue
  "#10B981", // emerald
  "#F59E0B", // amber
  "#EF4444", // red
  "#8B5CF6", // violet
  "#EC4899", // pink
  "#06B6D4", // cyan
  "#84CC16", // lime
]

export const LIQUIDITY_COLORS: Record<string, string> = {
  Investment: "#3B82F6", // blue
  Cash: "#10B981", // emerald
  Property: "#F59E0B", // amber
  Retirement: "#8B5CF6", // violet
  Other: "#6B7280", // gray
}

/** A liquidity group's colour; gray for one the palette does not name. */
export const liquidityColor = (classification: string): string =>
  LIQUIDITY_COLORS[classification] ?? LIQUIDITY_COLORS.Other

/** A sliver still shows: the narrowest segment of a bar, in percent. */
const MIN_BAR_SHARE = 1

/** The width of a share in a bar of proportions: none for one below zero. */
export const barShare = (percentage: number): number =>
  percentage < 0 ? 0 : Math.max(percentage, MIN_BAR_SHARE)

/**
 * The groups of a breakdown with their shares, for a bar of proportions: none
 * when one share is not known, as the others then have no whole to be part of.
 */
export function knownShares(
  breakdown: WealthSummary["classificationBreakdown"],
): { classification: string; percentage: number }[] {
  const known = breakdown.flatMap(({ classification, percentage }) =>
    percentage === null ? [] : [{ classification, percentage }],
  )
  return known.length === breakdown.length ? known : []
}
