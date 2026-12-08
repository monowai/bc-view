import type { SpendSheetRow, StatementProposal } from "types/independence"
import { makeSpendSheet, makeSpendSheetRow } from "@test-fixtures/independence"
import {
  compareMonth,
  comparisonTotal,
  lineId,
  statementCategories,
  recordedReview,
  statementRecord,
  type StatementReview,
  statementGroups,
  statementMonths,
} from "./statementSpend"

const review = (
  choices: StatementReview["choices"] = {},
  ignored: string[] = [],
): StatementReview => ({ choices, ignored: new Set(ignored) })

const line = (
  date: string | null,
  merchantKey: string,
  amount: number | null,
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

const proposal: StatementProposal & { currency: string } = {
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
    const months = statementMonths(proposal, review())

    expect(months.map((m) => m.month)).toEqual(["2026-10", "2026-11"])
    expect(months[0].read).toEqual({ Food: 10.1, Transport: 2.2 })
    expect(months[1].read).toEqual({ Food: 35 })
  })

  it("keeps unplaced spend out of every category, and says which days each month's lines cover", () => {
    const [october, november] = statementMonths(proposal, review())

    expect(november.unplaced).toBe(13)
    expect(october.unplaced).toBe(0)
    expect(october.firstDay).toBe("2026-10-14")
    expect(october.lastDay).toBe("2026-10-30")
  })

  it("moves a merchant's every line to the category the user chose, or out of all of them", () => {
    const [october, november] = statementMonths(
      proposal,
      review({ MYSTERY: "Transport", CAFE: null }),
    )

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
      review(),
    )[0].read.Food

    expect(sum).toBe(0.3)
  })
})

describe("statementMonths, with lines ignored", () => {
  it("counts an ignored line in no category and not as unplaced", () => {
    const [, november] = statementMonths(
      proposal,
      review({}, [lineId(0, 2), lineId(1, 1)]),
    )

    expect(november.read).toEqual({ Food: -5 })
    expect(november.unplaced).toBe(0)
  })
})

describe("statementMonths, with a line read without an amount", () => {
  const unread: StatementProposal = {
    ...proposal,
    cards: [
      {
        lastFour: "1111",
        subTotal: null,
        lines: [
          line("2026-11-02", "CAFE", 40, "Food"),
          line("2026-11-05", "CAFE", null, "Food"),
          line("2026-11-06", "MYSTERY", null, null),
        ],
      },
    ],
  }

  it("counts the line in no total, and says how many lines have no amount", () => {
    const [november] = statementMonths(unread, review())

    expect(november).toMatchObject({
      read: { Food: 40 },
      unplaced: 0,
      unread: 2,
      lastDay: "2026-11-06",
    })
  })

  it("does not count an ignored line without an amount", () => {
    const [november] = statementMonths(unread, review({}, [lineId(0, 1)]))

    expect(november.unread).toBe(1)
  })

  it("shows the line in its group with no amount, out of the group's total", () => {
    const [unplaced, food] = statementGroups(unread, review(), ["Food"])

    expect(food.lines.map((l) => l.amount)).toEqual([40, null])
    expect(food.total).toBe(40)
    expect(unplaced.total).toBe(0)
  })
})

describe("statementGroups", () => {
  const order = ["Transport", "Food", "Travel"]

  it("groups the lines by category: unplaced first, then the user's order, each by date", () => {
    const groups = statementGroups(proposal, review(), order)

    expect(groups.map((g) => g.label)).toEqual([
      "Not placed",
      "Transport",
      "Food",
    ])
    const food = groups[2]
    expect(food.lines.map((l) => l.date)).toEqual([
      "2026-10-14",
      "2026-11-02",
      "2026-11-03",
      null,
    ])
    expect(food.lines[2].amount).toBe(-5)
    expect(food.total).toBe(52.1)
  })

  it("moves a merchant's lines to the group the user chose, and keeps the groups in order", () => {
    const groups = statementGroups(
      proposal,
      review({ MYSTERY: "Travel", TRANSIT: "Food" }),
      order,
    )

    expect(groups.map((g) => g.label)).toEqual(["Food", "Travel"])
    expect(groups[1].lines.map((l) => l.merchantKey)).toEqual(["MYSTERY"])
  })

  it("puts an ignored line last, in a group of its own, summed but counted in no other total", () => {
    const groups = statementGroups(proposal, review({}, [lineId(0, 1)]), order)

    expect(groups.map((g) => g.label)).toEqual([
      "Not placed",
      "Food",
      "Ignored",
    ])
    expect(groups[2]).toMatchObject({
      kind: "ignored",
      category: null,
      total: 2.2,
    })
    expect(groups[0].total).toBe(13)
    expect(groups[2].lines.map((l) => l.id)).toEqual([lineId(0, 1)])
  })

  it("keeps a category named like a reserved group apart from the unplaced lines", () => {
    const groups = statementGroups(proposal, review({ TRANSIT: "unplaced" }), [
      "unplaced",
      ...order,
    ])

    expect(groups.map((g) => [g.kind, g.label, g.category])).toEqual([
      ["unplaced", "Not placed", null],
      ["category", "unplaced", "unplaced"],
      ["category", "Food", "Food"],
    ])
  })

  it("reads only the user's own choices, never a name every object inherits", () => {
    const inherited: StatementProposal = {
      ...proposal,
      cards: [
        {
          lastFour: "3333",
          subTotal: 1,
          lines: [line("2026-11-05", "constructor", 1, "Food")],
        },
      ],
    }

    expect(
      statementGroups(inherited, review(), order).map((g) => g.label),
    ).toEqual(["Food"])
    expect(statementMonths(inherited, review())[0].read).toEqual({ Food: 1 })
  })

  it("names each line by its merchant, else what was printed, and its card", () => {
    const [unplaced] = statementGroups(proposal, review(), order)

    expect(unplaced.lines[0]).toMatchObject({
      name: "MYSTERY 12345",
      merchantKey: "MYSTERY",
      lastFour: "2222",
    })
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
    typed: number | null,
    cardTotal: number | null = null,
    more = {},
  ): SpendSheetRow =>
    makeSpendSheetRow({
      categoryLabelId: categoryName.toLowerCase(),
      categoryName,
      budget: 100,
      actual: Math.max(typed ?? 0, cardTotal ?? 0),
      typed,
      cardTotal,
      ...more,
    })

  it("sets what was typed and the card total so far against the read, proposing the card total's change", () => {
    const compared = compareMonth(
      { Food: 35, Transport: 2.2 },
      sheetOf([row("Food", 600, 20), row("Transport", 5), row("Housing", 900)]),
      "SGD",
    )

    expect(compared).toEqual([
      {
        category: "Food",
        budget: 100,
        typed: 600,
        card: 20,
        read: 35,
        difference: 15,
      },
      {
        category: "Transport",
        budget: 100,
        typed: 5,
        card: 0,
        read: 2.2,
        difference: 2.2,
      },
    ])
  })

  it("counts nothing typed for a figure svc-retire seeded or estimated from the budget", () => {
    const compared = compareMonth(
      { Food: 35 },
      sheetOf([row("Food", null, null, { actual: 100, seeded: true })]),
      "SGD",
    )

    expect(compared?.map((c) => c.typed)).toEqual([null])
  })

  it("compares a category the month's sheet does not list against nothing recorded", () => {
    expect(compareMonth({ Travel: 50 }, sheetOf([]), "SGD")).toEqual([
      {
        category: "Travel",
        budget: null,
        typed: null,
        card: 0,
        read: 50,
        difference: 50,
      },
    ])
  })
})

describe("comparisonTotal", () => {
  it("adds the categories read, and keeps the whole month's budget apart", () => {
    const sheet = makeSpendSheet({
      currency: "SGD",
      rows: [
        makeSpendSheetRow({ categoryName: "Food", budget: 100.1 }),
        makeSpendSheetRow({ categoryName: "Housing", budget: 900.2 }),
        makeSpendSheetRow({ categoryName: "Travel", budget: null }),
      ],
    })
    expect(
      comparisonTotal(
        [
          {
            category: "Food",
            budget: 100.1,
            typed: 20,
            card: 10,
            read: 35.2,
            difference: 25.2,
          },
          {
            category: "Travel",
            budget: null,
            typed: null,
            card: 0,
            read: 0.1,
            difference: 0.1,
          },
          {
            category: "Transport",
            budget: 0.2,
            typed: 5,
            card: 2.2,
            read: 2.2,
            difference: 0,
          },
        ],
        sheet,
      ),
    ).toEqual({
      budget: 100.3,
      typed: 25,
      card: 12.2,
      read: 37.5,
      difference: 25.3,
      monthBudget: 1000.3,
    })
  })
})

describe("recordedReview", () => {
  it("starts a read from how its lines were recorded: the category per merchant, and the ignores", () => {
    const read: StatementProposal = {
      issuer: null,
      statementDate: null,
      paymentDueDate: null,
      currency: "SGD",
      cards: [
        {
          lastFour: "1111",
          subTotal: null,
          lines: [
            line("2026-11-02", "CAFE", 40, "Food"),
            line(null, "UNDATED", 9, "Food"),
            line("2026-11-03", "RIDE", 115, "Transport"),
            line("2026-11-04", "NEW", 7, "Food"),
          ],
        },
      ],
    }

    const review = recordedReview(read, [
      {
        recorded: true,
        categoryLabelId: "housing",
        categoryName: "Housing",
        ignored: false,
      },
      {
        recorded: true,
        categoryLabelId: "transport",
        categoryName: "Transport",
        ignored: true,
      },
      {
        recorded: false,
        categoryLabelId: null,
        categoryName: null,
        ignored: false,
      },
    ])

    expect(review.choices).toEqual({ CAFE: "Housing", RIDE: "Transport" })
    expect([...review.ignored]).toEqual([lineId(0, 2)])
  })
})

describe("statementCategories", () => {
  it("is every category of the month's form in its order, a label's description kept", () => {
    const sheet = makeSpendSheet({
      rows: [
        makeSpendSheetRow({ categoryLabelId: "food", categoryName: "Food" }),
        makeSpendSheetRow({ categoryLabelId: "gym", categoryName: "Gym" }),
      ],
    })
    const labels = [
      {
        id: "food",
        ownerId: "u",
        name: "Food",
        description: "Groceries",
        sortOrder: 1,
      },
      { id: "unused", ownerId: "u", name: "Unused", sortOrder: 2 },
    ]

    expect(statementCategories(sheet, labels)).toEqual([
      { name: "Food", description: "Groceries" },
      { name: "Gym" },
    ])
  })
})

describe("statementRecord", () => {
  const rows = [
    makeSpendSheetRow({ categoryLabelId: "food-id", categoryName: "Food" }),
    makeSpendSheetRow({ categoryLabelId: "gym-id", categoryName: "Gym" }),
  ]

  it("sends each dated line with an amount as reviewed: spend signed, its category's id, ignored marked", () => {
    const { request, unrecordable } = statementRecord(
      proposal,
      review({ MYSTERY: "Gym", TRANSIT: null }, [lineId(0, 2)]),
      rows,
    )

    expect(unrecordable).toBe(1)
    expect(request).toEqual({
      issuer: "Example Bank",
      statementDate: "2026-11-15",
      currency: "SGD",
      lines: [
        {
          lastFour: "1111",
          date: "2026-10-14",
          description: "CAFE 12345",
          amount: 10.1,
          categoryLabelId: "food-id",
          categoryName: "Food",
          ignored: false,
        },
        {
          lastFour: "1111",
          date: "2026-10-30",
          description: "TRANSIT 12345",
          amount: 2.2,
          categoryLabelId: null,
          categoryName: null,
          ignored: false,
        },
        {
          lastFour: "1111",
          date: "2026-11-02",
          description: "CAFE 12345",
          amount: 40,
          categoryLabelId: "food-id",
          categoryName: "Food",
          ignored: true,
        },
        {
          lastFour: "2222",
          date: "2026-11-03",
          description: "CAFE 12345",
          amount: -5,
          categoryLabelId: "food-id",
          categoryName: "Food",
          ignored: false,
        },
        {
          lastFour: "2222",
          date: "2026-11-04",
          description: "MYSTERY 12345",
          amount: 13,
          categoryLabelId: "gym-id",
          categoryName: "Gym",
          ignored: false,
        },
      ],
    })
  })

  it("leaves a line unplaced when its category is not on the form", () => {
    const { request } = statementRecord(proposal, review(), rows)

    expect(
      request.lines.find((l) => l.description === "TRANSIT 12345"),
    ).toMatchObject({ categoryLabelId: null, categoryName: null })
  })
})
