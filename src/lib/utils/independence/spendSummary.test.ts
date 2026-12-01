import {
  retirementBudgets,
  spendSheets,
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
      36_000,
      window,
    )
    expect(s).toMatchObject({ monthsEntered: 2, actual: 5500, budget: 5000 })
  })

  it("compares a part-filled month only with the budget of the categories filled in", () => {
    // Travel left blank: housing on budget is on budget, not 1,000 under.
    const s = spendSummary(
      [entry("2026-09", "housing", 2000)],
      budgets,
      24_000,
      window,
    )
    expect(s).toMatchObject({ actual: 2000, budget: 2000, annualDraw: 24_000 })
  })

  it("counts spend in a category the plan has no budget for as all over budget", () => {
    const s = spendSummary(
      [entry("2026-09", "housing", 2000), entry("2026-09", "gifts", 300)],
      budgets,
      24_000,
      window,
    )
    expect(s).toMatchObject({ actual: 2300, budget: 2000 })
  })

  it("adds overspend against budget to the planned annual draw", () => {
    // 2 months entered, 3,000 over budget in total: 18,000 a year over.
    const s = spendSummary(
      [entry("2026-09", "housing", 3500), entry("2026-10", "housing", 3500)],
      budgets,
      36_000,
      window,
    )
    expect(s?.annualDraw).toBe(54_000)
  })

  it("has no annual draw when the planned draw is unknown", () => {
    const s = spendSummary(
      [entry("2026-09", "housing", 3500)],
      budgets,
      undefined,
      window,
    )
    expect(s).toMatchObject({ actual: 3500 })
    expect(s?.annualDraw).toBeUndefined()
  })

  it("never draws less than nothing when well under budget", () => {
    const s = spendSummary(
      [entry("2026-09", "housing", 100)],
      budgets,
      12_000,
      window,
    )
    expect(s?.annualDraw).toBe(0)
  })

  it("ignores months outside the window", () => {
    const s = spendSummary(
      [entry("2026-01", "housing", 9000), entry("2026-10", "housing", 3000)],
      budgets,
      36_000,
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
      24_000,
      window,
    )
    expect(s).toMatchObject({ monthsEntered: 2, monthsEstimated: 1 })
  })

  it("is null when no month in the window has an actual", () => {
    expect(
      spendSummary([entry("2026-11", "housing", null)], budgets, 0, window),
    ).toBeNull()
  })
})

describe("spendSheets", () => {
  const months = ["2026-08", "2026-09", "2026-10", "2026-11"]

  it("lists each month with recorded spend, newest first, with its totals", () => {
    const sheets = spendSheets(
      [
        entry("2026-09", "food", 300),
        entry("2026-09", "rent", 1000),
        entry("2026-11", "food", 250),
        entry("2026-10", "food", null),
      ],
      { food: 400, rent: 1200 },
      months,
    )
    expect(sheets).toMatchObject([
      { month: "2026-11", actual: 250, budget: 400, estimated: false },
      { month: "2026-09", actual: 1300, budget: 1600, estimated: false },
    ])
  })

  it("flags a month svc-retire estimated throughout", () => {
    const sheets = spendSheets(
      [entry("2026-10", "food", 400, true)],
      { food: 400 },
      months,
    )
    expect(sheets).toMatchObject([
      { month: "2026-10", actual: 400, budget: 400, estimated: true },
    ])
  })

  it("breaks each month into its recorded categories, largest spend first", () => {
    const sheets = spendSheets(
      [
        entry("2026-09", "food", 300),
        entry("2026-09", "travel", null),
        entry("2026-09", "rent", 1000, true),
      ],
      { food: 400, rent: 1200 },
      months,
    )
    expect(sheets[0].categories).toEqual([
      {
        categoryLabelId: "rent",
        categoryName: "rent",
        actual: 1000,
        budget: 1200,
        estimated: true,
      },
      {
        categoryLabelId: "food",
        categoryName: "food",
        actual: 300,
        budget: 400,
        estimated: false,
      },
    ])
  })

  it("ignores months outside the window", () => {
    expect(spendSheets([entry("2025-01", "food", 10)], {}, months)).toEqual([])
  })
})
