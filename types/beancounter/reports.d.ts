import type { Currency } from "./asset"
import type { LeftOut } from "./leftOut"

// ============ Monthly Income Report ============

/**
 * Monthly income data for a single month.
 */
export interface MonthlyIncomeData {
  yearMonth: string
  income: number
}

/**
 * Individual asset that contributed to income within a group.
 */
export interface IncomeContributor {
  assetId: string
  assetCode: string
  assetName?: string
  totalIncome: number
}

/**
 * Income data aggregated by a grouping (assetClass, sector, currency, or market).
 */
export interface IncomeGroupData {
  groupKey: string
  totalIncome: number
  monthlyData: MonthlyIncomeData[]
  topContributors: IncomeContributor[]
}

/**
 * Response from the monthly income API.
 */
export interface MonthlyIncomeResponse {
  startMonth: string
  endMonth: string
  currency: string
  totalIncome: number
  groupBy: string
  months: MonthlyIncomeData[]
  groups: IncomeGroupData[]
}

// Performance / TWR types
export interface PerformanceDataPoint {
  date: string
  /** Null from the first day the portfolio is worth less than nothing. */
  growthOf1000: number | null
  marketValue: number | null
  netContributions: number | null
  cumulativeReturn: number | null
  /** Dividends alone. */
  cumulativeDividends: number | null
  /** Dividends, other income of a holding and interest on cash. Absent from an older svc-position. */
  cumulativeIncome?: number | null
}

export interface PerformanceData {
  currency: Currency
  series: PerformanceDataPoint[]
  firstTradeDate?: string // ISO date, null on cache hits
  /** Holdings that are in none of the figures. Absent from an older svc-position. */
  leftOut?: LeftOut[]
  /**
   * Holdings whose income alone is not counted, on every date; the other
   * figures count them. Absent from an older svc-position.
   */
  incomeLeftOut?: LeftOut[]
}

export interface PerformanceResponse {
  data: PerformanceData
}

// ── Net worth (svc-position GET /net-worth) ─────────────────────────────────
// The headline is computed server-side: every value is already in `currency`.
// The browser renders it and must not re-derive it from holdings.

export interface NetWorthClassification {
  classification: string
  value: number | null
  percentage: number | null
}

export interface NetWorthPortfolio {
  id: string
  code: string
  name: string
  /** The known part of it. */
  value: number | null
  percentage: number | null
  irr: number | null
  /** What `value` does not count. Absent from an older svc-position. */
  leftOut?: LeftOut[]
  /** Its change on the day of its last valuation, which `value` is not of. Absent from an older svc-position. */
  gainOnDay?: number | null
  /** What gainOnDay is measured on, as in {@link NetWorth}. */
  gainOnDayValue?: number | null
}

export interface NetWorth {
  asAt: string
  currency: string
  totalValue: number | null
  holdingsValue: number | null
  standaloneCompositeValue: number | null
  healthcareReserve: number | null
  gainOnDay: number | null
  /**
   * What the holdings counted in gainOnDay are worth, cash included: a balance
   * restated today is not in it. Absent from an older svc-position.
   */
  gainOnDayValue?: number | null
  /**
   * gainOnDay in percentage points, against gainOnDayValue less gainOnDay. An
   * svc-position that sends no gainOnDayValue measures it against totalValue.
   */
  gainOnDayPercent?: number | null
  /** Money into the portfolios today (>= 0): deposits and income. Absent from an older svc-position. */
  flowsInOnDay?: number | null
  /** Money out of the portfolios today (<= 0): withdrawals, deductions and expenses. */
  flowsOutOnDay?: number | null
  /** flowsInOnDay + flowsOutOnDay. */
  flowsOnDay?: number | null
  /**
   * Rolling 30-day move of the current holdings: their value now against
   * their prices 30 days ago, flows excluded. Null when svc-position could
   * not tell; absent from an older svc-position.
   */
  monthChange?: number | null
  /** monthChange in percentage points, against totalValue less monthChange. Null when monthChange is. */
  monthChangePercent?: number | null
  portfolioCount: number
  /** Sorted by value, descending. */
  classificationBreakdown: NetWorthClassification[]
  portfolios: NetWorthPortfolio[]
  /** What the totals and changes do not count. Absent from an older svc-position. */
  leftOut?: LeftOut[]
}

export interface NetWorthResponse {
  data: NetWorth
}
