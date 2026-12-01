import type { PlanExpense, SpendEntry } from "types/independence"
import { localIsoDate } from "@lib/formatters"

export const MONTHS_PER_YEAR = 12

/** `YYYY-MM` for a date, in local time. */
export function monthOf(date: Date): string {
  return localIsoDate(date).slice(0, 7)
}

/** Local midnight on the first day of a `YYYY-MM` month, `offset` months on. */
export function monthStart(month: string, offset = 0): Date {
  const [y, m] = month.split("-").map(Number)
  return new Date(y, m - 1 + offset, 1)
}

/** "November 2026" for a `YYYY-MM` month. */
export function monthLabel(month: string): string {
  return monthStart(month).toLocaleString("en-US", {
    month: "long",
    year: "numeric",
  })
}

/** Signed whole-unit money with a currency symbol, as the spend views show it. */
export function formatSpendMoney(n: number, currencySymbol: string): string {
  return `${n < 0 ? "-" : ""}${currencySymbol}${Math.abs(Math.round(n)).toLocaleString()}`
}

/**
 * A plan's monthly budget by category: its retirement-phase expenses only.
 * A plan can hold several rows for one category; their amounts add up.
 */
export function retirementBudgets(
  expenses: PlanExpense[] | undefined,
): Record<string, number> {
  const budgets: Record<string, number> = {}
  for (const e of expenses ?? []) {
    if (e.expensePhase === "WORKING") continue
    budgets[e.categoryLabelId] =
      (budgets[e.categoryLabelId] ?? 0) + e.monthlyAmount
  }
  return budgets
}

/** The `count` months ending in the month of `today`, oldest first. */
export function trailingMonths(today: Date, count: number): string[] {
  return Array.from({ length: count }, (_, i) =>
    monthOf(
      new Date(today.getFullYear(), today.getMonth() - (count - 1 - i), 1),
    ),
  )
}

export interface SpendSummary {
  /** Months in the window with at least one actual recorded. */
  monthsEntered: number
  /** Of those, months svc-retire estimated because the user left them unrecorded. */
  monthsEstimated: number
  /** Actual spend over those months. */
  actual: number
  /**
   * Budget for the same months, counting each month only the categories that
   * have an actual: a blank category is unrecorded, not unspent.
   */
  budget: number
  /**
   * The planned annual draw, moved by the overspend (or underspend) against
   * budget, annualised. Spending over budget comes straight out of the pot.
   * Undefined when the planned draw is not known.
   */
  annualDraw: number | undefined
}

/**
 * Sum recorded actual spend over the window and set it against the plan's
 * budget for the categories recorded. Null when no month in the window has
 * an actual yet.
 *
 * @param budgets monthly budget by category label id; a category with no
 *   budget counts as zero, so spending in it is all over budget.
 */
export function spendSummary(
  entries: SpendEntry[],
  budgets: Record<string, number>,
  plannedAnnualDraw: number | undefined,
  window: string[],
): SpendSummary | null {
  const inWindow = new Set(window)
  const months = new Set<string>()
  const typed = new Set<string>()
  let actual = 0
  let budget = 0
  for (const e of entries) {
    if (e.actual == null || !inWindow.has(e.month)) continue
    months.add(e.month)
    if (!e.estimated) typed.add(e.month)
    actual += e.actual
    budget += budgets[e.categoryLabelId] ?? 0
  }
  const monthsEntered = months.size
  if (monthsEntered === 0) return null
  const monthsEstimated = monthsEntered - typed.size
  const annualDraw =
    plannedAnnualDraw === undefined
      ? undefined
      : Math.max(
          plannedAnnualDraw +
            ((actual - budget) * MONTHS_PER_YEAR) / monthsEntered,
          0,
        )
  return { monthsEntered, monthsEstimated, actual, budget, annualDraw }
}

/** One month's expense sheet: what was recorded, against its budget. */
export interface SpendSheet {
  /** `YYYY-MM` */
  month: string
  actual: number
  budget: number
  /** Every actual this month was estimated by svc-retire. */
  estimated: boolean
  /** The categories recorded this month, largest spend first. */
  categories: SpendSheetLine[]
}

/** One category's recorded spend in a month, against its budget. */
export interface SpendSheetLine {
  categoryLabelId: string
  categoryName: string
  actual: number
  /** Zero when the plan has no budget for the category. */
  budget: number
  /** svc-retire filled this from the budget; the user left it unrecorded. */
  estimated: boolean
}

/**
 * The months in the window with recorded spend, newest first, each totalled
 * by {@link spendSummary} over that month alone.
 */
export function spendSheets(
  entries: SpendEntry[],
  budgets: Record<string, number>,
  window: string[],
): SpendSheet[] {
  return [...window].reverse().flatMap((month) => {
    const summary = spendSummary(entries, budgets, undefined, [month])
    return summary
      ? [
          {
            month,
            actual: summary.actual,
            budget: summary.budget,
            estimated: summary.monthsEstimated > 0,
            categories: sheetLines(entries, budgets, month),
          },
        ]
      : []
  })
}

function sheetLines(
  entries: SpendEntry[],
  budgets: Record<string, number>,
  month: string,
): SpendSheetLine[] {
  return entries
    .flatMap((e) =>
      e.month === month && e.actual != null
        ? [
            {
              categoryLabelId: e.categoryLabelId,
              categoryName: e.categoryName,
              actual: e.actual,
              budget: budgets[e.categoryLabelId] ?? 0,
              estimated: e.estimated,
            },
          ]
        : [],
    )
    .sort((a, b) => b.actual - a.actual)
}
