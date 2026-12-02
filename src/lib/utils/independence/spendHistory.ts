import type { SpendMonthSummary } from "types/independence"

export const OTHER_KEY = "__other__"

/**
 * Categorical hues in fixed order (validated: CVD and normal-vision
 * separation pass on a light surface). Three sit under 3:1 contrast, so the
 * chart always ships a legend and a table view.
 */
const CATEGORY_COLORS = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4"]
const OTHER_COLOR = "#94a3b8"
/** The chart never shrinks below this many months. */
const MIN_MONTHS = 6
const THOUSAND = 1000

/** Axis tick: "1.5K", not a rounded "2K" that misplaces the gridline. */
export function formatSpendTick(n: number): string {
  if (Math.abs(n) < THOUSAND) return String(n)
  const k = n / THOUSAND
  return `${Number.isInteger(k) ? k : k.toFixed(1)}K`
}

export interface SpendSeries {
  key: string
  name: string
  color: string
}

/** One month: actual by series key, plus totals. Null totals mean nothing recorded. */
export type SpendHistoryRow = {
  month: string
  actual: number | null
  budget: number | null
  /** svc-retire's budget less actual: positive is under budget. */
  variance: number | null
  /** svc-retire's actual as a percentage of budget; null when it sent none or the budget is zero. */
  percentOfBudget: number | null
  /** Every actual this month was estimated by svc-retire. */
  estimated: boolean
} & Record<string, number | string | boolean | null>

export interface SpendHistory {
  series: SpendSeries[]
  rows: SpendHistoryRow[]
}

/**
 * Shape svc-retire's recorded months for a monthly stacked chart: the
 * `maxSeries` largest categories over the window, the rest folded into Other.
 * Rows start at the first recorded month (at least six months shown), so a new
 * log is not a mostly empty plot. Each month's totals are svc-retire's: its
 * budget counts only the categories recorded.
 */
export function spendHistory(
  sheets: SpendMonthSummary[],
  months: string[],
  maxSeries = CATEGORY_COLORS.length,
): SpendHistory {
  const inWindow = new Set(months)
  const recorded = new Map(
    sheets.filter((s) => inWindow.has(s.month)).map((s) => [s.month, s]),
  )

  const totals = new Map<string, { name: string; total: number }>()
  for (const sheet of recorded.values()) {
    for (const c of sheet.categories) {
      const t = totals.get(c.categoryLabelId) ?? {
        name: c.categoryName,
        total: 0,
      }
      t.total += c.actual
      totals.set(c.categoryLabelId, t)
    }
  }
  const ranked = [...totals.entries()].sort((a, b) => b[1].total - a[1].total)
  // Each series needs a colour of its own: never more than the palette holds.
  const limit = Math.min(maxSeries, CATEGORY_COLORS.length)
  const top = ranked.slice(0, limit)
  const topKeys = new Set(top.map(([key]) => key))
  const series: SpendSeries[] = top.map(([key, t], i) => ({
    key,
    name: t.name,
    color: CATEGORY_COLORS[i],
  }))
  if (ranked.length > limit) {
    series.push({ key: OTHER_KEY, name: "Other", color: OTHER_COLOR })
  }

  const firstRecorded = months.findIndex((m) => recorded.has(m))
  const start =
    firstRecorded < 0
      ? 0
      : Math.max(0, Math.min(firstRecorded, months.length - MIN_MONTHS))
  const rows = months.slice(start).map((month) => {
    const sheet = recorded.get(month)
    const row: SpendHistoryRow = {
      month,
      actual: sheet?.actual ?? null,
      budget: sheet?.budget ?? null,
      variance: sheet?.variance ?? null,
      percentOfBudget:
        sheet && sheet.budget > 0 ? (sheet.percentOfBudget ?? null) : null,
      estimated: sheet?.estimated ?? false,
    }
    for (const c of sheet?.categories ?? []) {
      const key = topKeys.has(c.categoryLabelId) ? c.categoryLabelId : OTHER_KEY
      row[key] = ((row[key] as number | undefined) ?? 0) + c.actual
    }
    return row
  })
  return { series, rows }
}
