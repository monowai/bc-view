import type { SpendSheetRow, StatementProposal } from "types/independence"
import { makeSpendSheet } from "@test-fixtures/independence"
import {
  compareMonth,
  statementMerchants,
  statementMonths,
} from "./statementSpend"

const line = (
  date: string | null,
  merchantKey: string,
  amount: number,
  category: string | null,
  credit = false,
): StatementProposal["cards"][number]["lines"][number] => ({
  date,
  description: `${merchantKey} 12345`,
  amount,
  credit,
  merchantKey,
  merchant: null,
  category,
})

const proposal: StatementProposal = {
  issuer: "Example Bank",
  statementDate: "2026-11-15",
  paymentDueDate: null,
  currency: "SGD",
  cards: [
    {
      lastFour: "1111",
      subTotal: 60.3,
      lines: [
        line("2026-10-14", "CAFE", 10.1, "Food"),
        line("2026-10-30", "TRANSIT", 2.2, "Transport"),
        line("2026-11-02", "CAFE", 40.0, "Food"),
      ],
    },
    {
      lastFour: "2222",
      subTotal: 8,
      lines: [
        line("2026-11-03", "CAFE", 5.0, "Food", true),
        line("2026-11-04", "MYSTERY", 13.0, null),
        line(null, "UNDATED", 7.0, "Food"),
      ],
    },
  ],
}

describe("statementMonths", () => {
  it("puts each line in the month it is dated in, by category, refunds taken off", () => {
    const months = statementMonths(proposal, {})

    expect(months.map((m) => m.month)).toEqual(["2026-10", "2026-11"])
    expect(months[0].read).toEqual({ Food: 10.1, Transport: 2.2 })
    expect(months[1].read).toEqual({ Food: 35 })
  })

  it("keeps unplaced spend out of every category, and says which days each month's lines cover", () => {
    const [october, november] = statementMonths(proposal, {})

    expect(november.unplaced).toBe(13)
    expect(october.unplaced).toBe(0)
    expect(october.firstDay).toBe("2026-10-14")
    expect(october.lastDay).toBe("2026-10-30")
  })

  it("moves a merchant's every line to the category the user chose, or out of all of them", () => {
    const [october, november] = statementMonths(proposal, {
      MYSTERY: "Transport",
      CAFE: null,
    })

    expect(november.read).toEqual({ Transport: 13 })
    expect(november.unplaced).toBe(35)
    expect(october.read).toEqual({ Transport: 2.2 })
  })

  it("adds money in cents, so a total is never a float's approximation", () => {
    const sum = statementMonths(
      {
        ...proposal,
        cards: [
          {
            lastFour: null,
            subTotal: null,
            lines: [
              line("2026-11-01", "A", 0.1, "Food"),
              line("2026-11-01", "B", 0.2, "Food"),
            ],
          },
        ],
      },
      {},
    )[0].read.Food

    expect(sum).toBe(0.3)
  })
})

describe("statementMerchants", () => {
  it("lists each merchant once, unplaced first, with its lines, net amount and undated count", () => {
    const merchants = statementMerchants(proposal, {})

    expect(merchants.map((m) => m.merchantKey)).toEqual([
      "MYSTERY",
      "CAFE",
      "UNDATED",
      "TRANSIT",
    ])
    const cafe = merchants.find((m) => m.merchantKey === "CAFE")
    expect(cafe).toMatchObject({ lines: 3, amount: 45.1, category: "Food" })
    expect(merchants.find((m) => m.merchantKey === "UNDATED")?.undated).toBe(1)
  })

  it("shows the user's choice over the read's suggestion", () => {
    const merchants = statementMerchants(proposal, { MYSTERY: "Transport" })

    expect(merchants.find((m) => m.merchantKey === "MYSTERY")?.category).toBe(
      "Transport",
    )
  })
})

describe("compareMonth", () => {
  const sheetOf = (rows: SpendSheetRow[]): ReturnType<typeof makeSpendSheet> =>
    makeSpendSheet({ currency: "SGD", rows })

  it("never compares a statement with spend kept in another currency", () => {
    expect(compareMonth({ Food: 35 }, sheetOf([]), "NZD")).toBeNull()
    expect(
      compareMonth({ Food: 35 }, makeSpendSheet({ currency: null }), "SGD"),
    ).toBeNull()
  })

  const row = (
    categoryName: string,
    actual: number | null,
    more = {},
  ): SpendSheetRow =>
    ({
      categoryLabelId: categoryName.toLowerCase(),
      categoryName,
      budget: 100,
      actual,
      estimated: false,
      seeded: false,
      ...more,
    }) as SpendSheetRow

  it("sets the spend typed against the spend read, and proposes the difference", () => {
    const compared = compareMonth(
      { Food: 35, Transport: 2.2 },
      sheetOf([row("Food", 20), row("Transport", 5), row("Housing", 900)]),
      "SGD",
    )

    expect(compared).toEqual([
      { category: "Food", typed: 20, read: 35, difference: 15 },
      { category: "Transport", typed: 5, read: 2.2, difference: -2.8 },
    ])
  })

  it("counts nothing typed for a figure svc-retire seeded or estimated from the budget", () => {
    const compared = compareMonth(
      { Food: 35, Transport: 2 },
      sheetOf([
        row("Food", 100, { seeded: true }),
        row("Transport", 100, { estimated: true }),
      ]),
      "SGD",
    )

    expect(compared?.map((c) => c.typed)).toEqual([0, 0])
    expect(compared?.map((c) => c.difference)).toEqual([35, 2])
  })

  it("compares a category the month's sheet does not list against nothing typed", () => {
    expect(compareMonth({ Travel: 50 }, sheetOf([]), "SGD")).toEqual([
      { category: "Travel", typed: 0, read: 50, difference: 50 },
    ])
  })
})
