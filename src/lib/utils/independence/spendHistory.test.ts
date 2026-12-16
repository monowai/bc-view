import { formatSpendTick, spendHistory, OTHER_KEY } from "./spendHistory"
import type { SpendMonthSummary } from "types/independence"
import { makeSpendMonthSummary } from "@test-fixtures/independence"

/** A recorded month from its categories' actuals; budget as svc-retire totals it. */
const sheet = (
  month: string,
  actuals: Record<string, number>,
  budget = 0,
  estimated = false,
): SpendMonthSummary =>
  makeSpendMonthSummary({
    month,
    actual: Object.values(actuals).reduce((t, n) => t + n, 0),
    budget,
    estimated,
    categories: Object.entries(actuals).map(([id, actual]) => ({
      categoryLabelId: id,
      categoryName: id.toUpperCase(),
      actual,
      budget: null,
      estimated,
      typed: actual,
      cardTotal: null,
    })),
  })

describe("spendHistory", () => {
  const months = ["2026-09", "2026-10", "2026-11"]
  const sevenCategories = sheet(
    "2026-09",
    Object.fromEntries(
      ["c1", "c2", "c3", "c4", "c5", "c6", "c7"].map((c, i) => [
        c,
        (i + 1) * 100,
      ]),
    ),
  )
  it("gives one row per month, oldest first, with the sheets' actual and budget totals", () => {
    const h = spendHistory(
      [
        sheet("2026-10", { a: 900 }, 1000),
        sheet("2026-09", { a: 1200, b: 400 }, 1500),
      ],
      months,
    )
    expect(h.rows.map((r) => r.month)).toEqual(months)
    expect(h.rows[0]).toEqual(
      expect.objectContaining({ actual: 1600, budget: 1500 }),
    )
    expect(h.rows[0]).not.toHaveProperty("projected")
    expect(h.rows[1]).toMatchObject({ actual: 900, budget: 1000 })
  })

  it("leaves a month with nothing recorded empty rather than zero", () => {
    const h = spendHistory([sheet("2026-09", { a: 1200 })], months)
    expect(h.rows[2]).toMatchObject({ actual: null, budget: null })
  })

  it("stacks the largest categories by total and folds the rest into Other", () => {
    const h = spendHistory([sevenCategories], months, 5)
    expect(h.series.map((s) => s.key)).toEqual([
      "c7",
      "c6",
      "c5",
      "c4",
      "c3",
      OTHER_KEY,
    ])
    // c1 + c2 = 300 folded into Other.
    expect(h.rows[0][OTHER_KEY]).toBe(300)
  })

  it("never asks for more series than it has colours for", () => {
    const h = spendHistory([sevenCategories], months, 10)
    expect(h.series).toHaveLength(6)
    expect(h.series[5].key).toBe(OTHER_KEY)
    expect(h.series.every((s) => typeof s.color === "string")).toBe(true)
  })

  it("keeps a category's colour fixed by its rank over the whole window", () => {
    const h = spendHistory(
      [sheet("2026-10", { b: 900 }), sheet("2026-09", { a: 100 })],
      months,
    )
    expect(h.series[0]).toMatchObject({ key: "b", name: "B" })
    expect(h.series[1]).toMatchObject({ key: "a", name: "A" })
    expect(h.series[0].color).not.toBe(h.series[1].color)
  })

  it("flags a month whose actuals the system estimated", () => {
    const h = spendHistory(
      [sheet("2026-10", { a: 900 }), sheet("2026-09", { a: 1000 }, 0, true)],
      months,
    )
    expect(h.rows[0].estimated).toBe(true)
    expect(h.rows[1].estimated).toBe(false)
  })

  it("has no series when nothing is recorded", () => {
    expect(spendHistory([], months).series).toEqual([])
  })

  it("starts at the first recorded month, showing at least six months", () => {
    const year = Array.from(
      { length: 11 },
      (_, i) => `2026-${String(i + 1).padStart(2, "0")}`,
    )
    const late = spendHistory([sheet("2026-10", { a: 100 })], year)
    expect(late.rows.map((r) => r.month)).toEqual([
      "2026-06",
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
    ])
    const early = spendHistory([sheet("2026-02", { a: 100 })], year)
    expect(early.rows[0].month).toBe("2026-02")
  })
})

describe("formatSpendTick", () => {
  it("keeps the half-thousands a compact axis would round away", () => {
    expect(formatSpendTick(0)).toBe("0")
    expect(formatSpendTick(1500)).toBe("1.5K")
    expect(formatSpendTick(3000)).toBe("3K")
    expect(formatSpendTick(450)).toBe("450")
  })
})
