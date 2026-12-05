import type { ExpenseFormEntry, PlanExpense } from "types/independence"

/**
 * The work plan expenses a stage in `currency` can copy: those with an amount,
 * in the stage's own currency. Amounts are copied, never converted.
 */
export function copyableWorkingExpenses(
  working: PlanExpense[],
  currency: string,
): PlanExpense[] {
  return working.filter((e) => e.currency === currency && e.monthlyAmount > 0)
}

/**
 * `expenses` with each category the work plan holds set to `percent` of its
 * working amount, rounded, and paid on the same day. Other categories are kept.
 */
export function applyWorkingExpenses(
  expenses: ExpenseFormEntry[],
  working: PlanExpense[],
  percent: number,
): ExpenseFormEntry[] {
  const byCategory = new Map(working.map((e) => [e.categoryLabelId, e]))
  return expenses.map((expense) => {
    const match = byCategory.get(expense.categoryLabelId)
    return match
      ? {
          ...expense,
          monthlyAmount: Math.round((match.monthlyAmount * percent) / 100),
          dueDay: match.dueDay ?? null,
        }
      : expense
  })
}
