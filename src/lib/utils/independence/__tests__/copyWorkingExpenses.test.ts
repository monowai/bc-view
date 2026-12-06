import {
  applyWorkingExpenses,
  copyableWorkingExpenses,
} from "@lib/independence/copyWorkingExpenses"
import type { ExpenseFormEntry, PlanExpense } from "types/independence"

const working = (
  categoryLabelId: string,
  monthlyAmount: number,
  currency = "NZD",
  dueDay: number | null = null,
): PlanExpense => ({
  id: `exp-${categoryLabelId}`,
  planId: "wp-1",
  categoryLabelId,
  categoryName: categoryLabelId,
  monthlyAmount,
  currency,
  sortOrder: 0,
  expensePhase: "WORKING",
  dueDay,
})

const row = (
  categoryLabelId: string,
  monthlyAmount = 0,
  dueDay: number | null = null,
): ExpenseFormEntry => ({
  categoryLabelId,
  categoryName: categoryLabelId,
  monthlyAmount,
  dueDay,
})

describe("copyableWorkingExpenses", () => {
  it("keeps only expenses in the stage's currency", () => {
    const result = copyableWorkingExpenses(
      [working("housing", 2000, "NZD"), working("food", 500, "USD")],
      "NZD",
    )
    expect(result.map((e) => e.categoryLabelId)).toEqual(["housing"])
  })

  it("drops expenses with no amount", () => {
    const result = copyableWorkingExpenses(
      [working("housing", 2000), working("food", 0)],
      "NZD",
    )
    expect(result.map((e) => e.categoryLabelId)).toEqual(["housing"])
  })
})

describe("applyWorkingExpenses", () => {
  it("sets a matched category to the percent of its working amount, rounded", () => {
    const [result] = applyWorkingExpenses(
      [row("housing")],
      [working("housing", 1234)],
      80,
    )
    expect(result.monthlyAmount).toBe(987)
  })

  it("carries the working expense's paid-on day", () => {
    const [result] = applyWorkingExpenses(
      [row("housing", 0, 3)],
      [working("housing", 1000, "NZD", 15)],
      100,
    )
    expect(result.dueDay).toBe(15)
  })

  it("pays a matched category with the rest when the working expense has no day", () => {
    const [result] = applyWorkingExpenses(
      [row("housing", 0, 3)],
      [working("housing", 1000)],
      100,
    )
    expect(result.dueDay).toBeNull()
  })

  it("keeps a category the work plan does not hold", () => {
    const untouched = row("travel", 300, 9)
    const [result] = applyWorkingExpenses(
      [untouched],
      [working("housing", 1000)],
      80,
    )
    expect(result).toEqual(untouched)
  })
})
