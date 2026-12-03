import {
  monthsThrough,
  retirementBudgets,
  spendSummary,
  trailingMonths,
} from "./spendSummary"
import type { PlanExpense, SpendEntry } from "types/independence"

const entry = (
  month: string,
  categoryLabelId: string,
  actual: number | null,
  estimated = false,
): SpendEntry => ({
  month,
  categoryLabelId,
  categoryName: categoryLabelId,
  actual,
  currency: "SGD",
  estimated,
})

const expense = (
  categoryLabelId: string,
  monthlyAmount: number,
  expensePhase?: PlanExpense["expensePhase"],
): PlanExpense => ({
  id: `${categoryLabelId}-${monthlyAmount}`,
  planId: "p1",
  categoryLabelId,
  categoryName: categoryLabelId,
  monthlyAmount,
  currency: "SGD",
  sortOrder: 0,
  expensePhase,
})

describe("retirementBudgets", () => {
  it("adds up several rows for one category and leaves out working-life rows", () => {
    expect(
      retirementBudgets([
        expense("housing", 2000),
        expense("housing", 500, "RETIREMENT"),
        expense("housing", 900, "WORKING"),
        expense("travel", 300),
      ]),
    ).toEqual({ housing: 2500, travel: 300 })
  })
})

describe("monthsThrough", () => {
  const window = ["2026-11", "2026-12"]

  it("carries the months on to a later one, across the year end", () => {
    expect(monthsThrough(window, "2027-02")).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
      "2027-02",
    ])
  })

  it("leaves the months as they are for none, or one already inside them", () => {
    expect(monthsThrough(window)).toEqual(window)
    expect(monthsThrough(window, "2026-11")).toEqual(window)
  })
})

describe("trailingMonths", () => {
  it("lists the window ending in the current month, oldest first", () => {
    expect(trailingMonths(new Date(2026, 1, 15), 3)).toEqual([
      "2025-12",
      "2026-01",
      "2026-02",
    ])
  })
})

describe("spendSummary", () => {
  const window = ["2026-09", "2026-10", "2026-11"]
  const budgets = { housing: 2000, travel: 1000 }

  it("totals actual spend over the months that have an actual", () => {
    const s = spendSummary(
      [
        entry("2026-09", "housing", 2000),
        entry("2026-09", "travel", 1500),
        entry("2026-10", "housing", 2000),
        entry("2026-11", "housing", null),
      ],
      budgets,
      window,
    )
    expect(s).toMatchObject({ monthsEntered: 2, actual: 5500, budget: 5000 })
  })

  it("compares a part-filled month only with the budget of the categories filled in", () => {
    // Travel left blank: housing on budget is on budget, not 1,000 under.
    const s = spendSummary([entry("2026-09", "housing", 2000)], budgets, window)
    expect(s).toMatchObject({ actual: 2000, budget: 2000 })
  })

  it("counts spend in a category the plan has no budget for as all over budget", () => {
    const s = spendSummary(
      [entry("2026-09", "housing", 2000), entry("2026-09", "gifts", 300)],
      budgets,
      window,
    )
    expect(s).toMatchObject({ actual: 2300, budget: 2000 })
  })

  it("ignores months outside the window", () => {
    const s = spendSummary(
      [entry("2026-01", "housing", 9000), entry("2026-10", "housing", 3000)],
      budgets,
      window,
    )
    expect(s).toMatchObject({ monthsEntered: 1, actual: 3000 })
  })

  it("counts the months the system estimated", () => {
    const s = spendSummary(
      [
        entry("2026-09", "housing", 2000, true),
        entry("2026-10", "housing", 2100),
      ],
      budgets,
      window,
    )
    expect(s).toMatchObject({ monthsEntered: 2, monthsEstimated: 1 })
  })

  it("is null when no month in the window has an actual", () => {
    expect(
      spendSummary([entry("2026-11", "housing", null)], budgets, window),
    ).toBeNull()
  })
})
