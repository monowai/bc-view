import type {
  LinePurpose,
  SpendSheetRow,
  StatementLineRecord,
  StatementProposal,
} from "types/independence"
import {
  makeSpendSheet,
  makeSpendSheetRow,
  makeStatementLineRecord,
} from "@test-fixtures/independence"
import {
  compareMonth,
  comparisonTotal,
  countedCard,
  confirmLines,
  lineId,
  manualKey,
  linesToConfirm,
  placeMerchant,
  proposalOf,
  statementCategories,
  recordedReview,
  statementRecord,
  type ReviewGroup,
  type StatementReview,
  statementGroups,
  statementMonths,
  toggleIgnored,
  unbalancedCards,
  withoutBilled,
} from "./statementSpend"

const review = (
  choices: StatementReview["choices"] = {},
  ignored: string[] = [],
  confirmed: string[] = [],
  manual: StatementReview["manual"] = {},
): StatementReview => ({
  choices,
  purposes: {},
  ignored: new Set(ignored),
  cardsPaid: new Set(),
  confirmed: new Set(confirmed),
  manual,
})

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
  it("puts each line in the month it is dated in, newest month first, by category, refunds taken off", () => {
    const months = statementMonths(proposal, review())

    expect(months.map((m) => m.month)).toEqual(["2026-11", "2026-10"])
    expect(months[0].read).toEqual({ Food: 35 })
    expect(months[1].read).toEqual({ Food: 10.1, Transport: 2.2 })
  })

  it("keeps unplaced spend out of every category, and says which days each month's lines cover", () => {
    const [november, october] = statementMonths(proposal, review())

    expect(november.unplaced).toBe(13)
    expect(october.unplaced).toBe(0)
    expect(october.firstDay).toBe("2026-10-14")
    expect(october.lastDay).toBe("2026-10-30")
  })

  it("moves a merchant's every line to the category the user chose, or out of all of them", () => {
    const [november, october] = statementMonths(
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
    const [november] = statementMonths(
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

describe("confirming", () => {
  const order = ["Transport", "Food", "Travel"]
  const all = [lineId(0, 0), lineId(0, 1), lineId(0, 2), lineId(1, 0)]
  const group = (r: StatementReview, label: string): ReviewGroup | undefined =>
    statementGroups(proposal, r, order).find((g) => g.label === label)

  it("counts a group's lines left to confirm; a line without a date has nothing to confirm", () => {
    expect(group(review(), "Food")).toMatchObject({ toConfirm: 3 })

    const some = review({}, [], [lineId(0, 0)])
    expect(group(some, "Food")).toMatchObject({ toConfirm: 2 })
    expect(group(some, "Food")?.lines.map((l) => l.confirmed)).toEqual([
      true,
      false,
      false,
      null,
    ])
  })

  it("needs an unplaced line placed or ignored before nothing is left", () => {
    const left = (r: StatementReview): number =>
      linesToConfirm(statementGroups(proposal, r, order))

    expect(left(review())).toBe(5)
    expect(left(review({}, [], all))).toBe(1)
    expect(left(review({}, [lineId(1, 1)], all))).toBe(0)
    expect(left(review({ MYSTERY: "Food" }, [], [...all, lineId(1, 1)]))).toBe(
      0,
    )
  })

  it("confirms and unconfirms the lines given, leaving the others", () => {
    const some = confirmLines(review({}, [], [all[0]]), [all[1], all[2]], true)
    expect([...some.confirmed]).toEqual([all[0], all[1], all[2]])
    expect([...confirmLines(some, [all[0]], false).confirmed]).toEqual([
      all[1],
      all[2],
    ])
  })

  it("confirms every line of a merchant the user puts in a category, but no ignored one and no other", () => {
    const moved = placeMerchant(
      proposal,
      review({}, [all[0]]),
      "CAFE",
      "Travel",
    )

    expect(moved.choices).toEqual({ CAFE: "Travel" })
    expect(moved.confirmed.has(all[0])).toBe(false)
    expect(moved.confirmed.size).toBeGreaterThan(0)
    expect(moved.confirmed.has(lineId(0, 1))).toBe(false)
  })

  it("asks again for a merchant's lines taken out of their category", () => {
    const moved = placeMerchant(proposal, review({}, [], all), "CAFE", null)

    expect([...moved.confirmed]).toEqual([lineId(0, 1)])
  })

  it("asks again for a line ignored and then restored", () => {
    const ignored = toggleIgnored(review({}, [], all), all[1])
    expect([...ignored.ignored]).toEqual([all[1]])

    const restored = toggleIgnored(ignored, all[1])
    expect(restored.ignored.size).toBe(0)
    expect(restored.confirmed.has(all[1])).toBe(false)
    expect(restored.confirmed.has(all[0])).toBe(true)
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
      actual: (typed ?? 0) + (cardTotal ?? 0),
      typed,
      cardTotal,
      ...more,
    })

  it("sets the spend entered by hand plus the card total, this statement's spend in it, against the budget", () => {
    const compared = compareMonth(
      { Food: 35, Transport: 2.2 },
      sheetOf([
        row("Food", 60.1, 20.2),
        row("Transport", 105),
        row("Housing", 900),
      ]),
      "SGD",
    )

    expect(compared).toEqual([
      {
        category: "Food",
        budget: 100,
        manual: 60.1,
        card: 55.2,
        total: 115.3,
        left: -15.3,
        choosable: true,
        coverable: true,
        choice: "KEEP",
      },
      {
        category: "Transport",
        budget: 100,
        manual: 105,
        card: 2.2,
        total: 107.2,
        left: -7.2,
        choosable: true,
        coverable: true,
        choice: "KEEP",
      },
    ])
  })

  it("takes out of the card total what this statement already brought in, so its spend counts once", () => {
    const [food] =
      compareMonth(
        { Food: 50 },
        sheetOf([row("Food", null, 55.2)]),
        "SGD",
        {},
        { Food: 35 },
      ) ?? []

    expect(food.card).toBe(70.2)
    expect(food.total).toBe(70.2)
  })

  it("shows what the manual figure becomes once the user says what it was", () => {
    const sheet = sheetOf([row("Food", 60.1, 20.2), row("Transport", 30)])
    const read = { Food: 35, Transport: 40 }

    expect(
      compareMonth(read, sheet, "SGD", { Food: "COVER", Transport: "REPLACE" }),
    ).toEqual([
      {
        category: "Food",
        budget: 100,
        manual: 25.1,
        manualWas: 60.1,
        card: 55.2,
        total: 80.3,
        left: 19.7,
        choosable: true,
        coverable: true,
        choice: "COVER",
      },
      {
        category: "Transport",
        budget: 100,
        manual: 0,
        manualWas: 30,
        card: 40,
        total: 40,
        left: 60,
        choosable: true,
        coverable: false,
        choice: "REPLACE",
      },
    ])
  })

  it("covers a manual figure by what this recording adds, not what the statement brought in before", () => {
    const sheet = sheetOf([row("Food", 60.1, 55.2), row("Transport", 30, 40)])
    const counted = { Food: 35, Transport: 40 }

    const [food, transport] =
      compareMonth(
        { Food: 50, Transport: 40 },
        sheet,
        "SGD",
        { Food: "COVER", Transport: "REPLACE" },
        counted,
      ) ?? []

    expect(food.manual).toBe(45.1)
    expect(food.coverable).toBe(true)
    expect(transport.choosable).toBe(false)
    expect(transport.manual).toBe(30)
  })

  it("leaves nothing of a manual figure the card spend covers more than", () => {
    const [food] =
      compareMonth({ Food: 80 }, sheetOf([row("Food", 60.1)]), "SGD", {
        Food: "COVER",
      }) ?? []

    expect(food.manual).toBe(0)
    expect(food.manualWas).toBe(60.1)
    expect(food.coverable).toBe(false)
    expect(food.choice).toBe("REPLACE")
  })

  it("keeps a manual figure as it is when the user keeps it", () => {
    const compared = compareMonth(
      { Food: 35 },
      sheetOf([row("Food", 60.1)]),
      "SGD",
      { Food: "KEEP" },
    )

    expect(compared?.map((c) => [c.manual, c.manualWas])).toEqual([
      [60.1, undefined],
    ])
  })

  it("counts nothing entered by hand when only the card total is recorded", () => {
    const compared = compareMonth(
      { Food: 35 },
      sheetOf([row("Food", null, 30, { actual: 30 })]),
      "SGD",
    )

    expect(compared).toEqual([
      {
        category: "Food",
        budget: 100,
        manual: null,
        card: 65,
        total: 65,
        left: 35,
        choosable: false,
        coverable: false,
        choice: "KEEP",
      },
    ])
  })

  it("shows a category the month's sheet does not list as nothing recorded, with no budget", () => {
    expect(compareMonth({ Travel: 50 }, sheetOf([]), "SGD")).toEqual([
      {
        category: "Travel",
        budget: null,
        manual: null,
        card: 50,
        total: 50,
        left: null,
        choosable: false,
        coverable: false,
        choice: "KEEP",
      },
    ])
  })

  it("asks nothing of a manual figure the statement adds no card spend to", () => {
    const compared = compareMonth(
      { Food: -5 },
      sheetOf([row("Food", 60)]),
      "SGD",
    )

    expect(compared?.[0].choosable).toBe(false)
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
            manual: 20,
            card: 10.1,
            total: 30.1,
            left: 70,
            choosable: false,
            coverable: false,
            choice: "KEEP",
          },
          {
            category: "Travel",
            budget: null,
            manual: null,
            card: 0.1,
            total: 0.1,
            left: null,
            choosable: false,
            coverable: false,
            choice: "KEEP",
          },
          {
            category: "Transport",
            budget: 0.2,
            manual: 5,
            card: 2.2,
            total: 7.2,
            left: -7,
            choosable: false,
            coverable: false,
            choice: "KEEP",
          },
        ],
        sheet,
      ),
    ).toEqual({
      budget: 100.3,
      manual: 25,
      card: 12.4,
      total: 37.4,
      left: 62.9,
      monthBudget: 1000.3,
    })
  })
})

describe("countedCard", () => {
  const recordedAs = (
    categoryName: string | null,
    more: Partial<StatementLineRecord> = {},
  ): StatementLineRecord => ({
    recorded: true,
    categoryLabelId: categoryName?.toLowerCase() ?? null,
    categoryName,
    ignored: false,
    confirmed: true,
    counted: true,
    ...more,
  })

  it("sums by month and category the lines svc-retire counts, as they were recorded", () => {
    expect(
      countedCard(proposal, [
        recordedAs("Food"),
        recordedAs("Transport"),
        recordedAs("Food"),
        recordedAs("Food"),
        recordedAs("Housing"),
      ]),
    ).toEqual({
      "2026-10": { Food: 10.1, Transport: 2.2 },
      "2026-11": { Food: 35, Housing: 13 },
    })
  })

  it("counts only the lines svc-retire says it counts, confirmed or not", () => {
    expect(
      countedCard(proposal, [
        recordedAs("Food", { ignored: true, counted: false }),
        recordedAs("Transport", { counted: false }),
        recordedAs("Food", { recorded: false, counted: false }),
        recordedAs("Food", { confirmed: false }),
      ]),
    ).toEqual({ "2026-11": { Food: -5 } })
  })
})

describe("withoutBilled", () => {
  const record = (billed: boolean): StatementLineRecord =>
    makeStatementLineRecord({ billed })
  const read: StatementProposal = {
    issuer: "Example Bank",
    statementDate: "2026-11-10",
    paymentDueDate: null,
    currency: "SGD",
    unbilled: true,
    cards: [
      {
        lastFour: "1111",
        subTotal: null,
        lines: [
          line(null, "UNDATED", 9, "Food"),
          line("2026-11-02", "CAFE", 40, "Food"),
          line("2026-11-03", "RIDE", 15, "Transport"),
        ],
      },
    ],
  }

  it("takes out the lines a recorded statement has, keeping each other line with its record", () => {
    const left = withoutBilled(read, [record(true), record(false)])

    expect(left.proposal.cards[0].lines.map((l) => l.merchantKey)).toEqual([
      "UNDATED",
      "RIDE",
    ])
    expect(left.records).toEqual([record(false)])
  })

  it("is recorded, and continued, as unbilled", () => {
    const { request } = statementRecord(
      { ...read, currency: "SGD" },
      review(),
      [],
    )

    expect(request.unbilled).toBe(true)
    expect(
      proposalOf({
        issuer: null,
        statementDate: null,
        currency: "SGD",
        lines: [],
        unbilled: true,
      }).unbilled,
    ).toBe(true)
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

    const review = recordedReview(
      read,
      [
        {
          recorded: true,
          categoryLabelId: "housing",
          categoryName: "Housing",
          ignored: false,
          confirmed: true,
          counted: false,
        },
        {
          recorded: true,
          categoryLabelId: "transport",
          categoryName: "Transport",
          ignored: true,
          confirmed: true,
          counted: false,
        },
        makeStatementLineRecord(),
      ],
      ["Housing", "Transport"],
    )

    expect(review.choices).toEqual({ CAFE: "Housing", RIDE: "Transport" })
    expect([...review.ignored]).toEqual([lineId(0, 2)])
    expect([...review.confirmed]).toEqual([lineId(0, 0)])
  })

  describe("what the user chose on earlier statements", () => {
    const remembering = (
      categoryName: string | null,
      purpose: LinePurpose = "SPEND",
    ): StatementLineRecord =>
      makeStatementLineRecord({ remembered: { categoryName, purpose } })
    const reviewOf = (
      records: StatementLineRecord[],
      ...keys: string[]
    ): StatementReview =>
      recordedReview(
        {
          ...proposal,
          cards: [
            {
              ...proposal.cards[0],
              lines: keys.map((key) => line("2026-11-02", key, 40, "Food")),
            },
          ],
        },
        records,
        ["Food", "Housing"],
      )

    it("places a new line in it, over the reader's suggestion, still to confirm", () => {
      const start = reviewOf(
        [remembering("Housing"), remembering(null, "TRANSFER")],
        "LANDLORD",
        "SAVINGS",
      )

      expect(start.choices).toEqual({ LANDLORD: "Housing" })
      expect(start.purposes).toEqual({ LANDLORD: "SPEND", SAVINGS: "TRANSFER" })
      expect(start.confirmed.size).toBe(0)
    })

    it("leaves the reader's suggestions for a payee paid and paying whose lines are for different things", () => {
      const start = recordedReview(
        {
          ...proposal,
          cards: [
            {
              ...proposal.cards[0],
              lines: [
                line("2026-11-02", "FRIEND", 40, "Food"),
                {
                  ...line("2026-11-03", "FRIEND", 5, "Food"),
                  credit: true,
                },
              ],
            },
          ],
        },
        [remembering("Housing"), remembering(null, "INCOME")],
        ["Food", "Housing"],
      )

      expect(start.purposes).toEqual({})
      expect(start.choices).toEqual({})
    })

    it("leaves the reader's suggestion when the category is gone", () => {
      const start = reviewOf([remembering("Old name")], "LANDLORD")

      expect(start.choices).toEqual({})
      expect(start.purposes).toEqual({})
    })

    it("gives way to how the merchant's lines were recorded on this statement, and to a card payment", () => {
      const start = reviewOf(
        [
          {
            ...remembering(null),
            remembered: null,
            recorded: true,
            categoryName: "Food",
          },
          remembering("Housing"),
          { ...remembering("Housing"), paysCard: true },
        ],
        "SHOP",
        "SHOP",
        "CARD",
      )

      expect(start.choices.SHOP).toBe("Food")
      expect(start.purposes.CARD).toBe("TRANSFER")
    })
  })

  it("asks again for a confirmed line whose merchant was recorded in another category since", () => {
    const read: StatementProposal = {
      ...proposal,
      cards: [
        {
          lastFour: "1111",
          subTotal: null,
          lines: [
            line("2026-11-02", "CAFE", 40, "Food"),
            line("2026-11-03", "CAFE", 5, "Food"),
          ],
        },
      ],
    }
    const recordedIn = (name: string): StatementLineRecord => ({
      recorded: true,
      categoryLabelId: name,
      categoryName: name,
      ignored: false,
      confirmed: true,
      counted: false,
    })

    const start = recordedReview(
      read,
      [recordedIn("Food"), recordedIn("Gym")],
      ["Food", "Gym"],
    )

    expect(start.choices).toEqual({ CAFE: "Gym" })
    expect([...start.confirmed]).toEqual([lineId(0, 1)])
  })

  it("leaves a line unplaced and to confirm when its recorded category is gone", () => {
    const read: StatementProposal = {
      ...proposal,
      cards: [
        {
          ...proposal.cards[0],
          lines: [line("2026-11-02", "CAFE", 40, "Food")],
        },
      ],
    }
    const start = recordedReview(
      read,
      [
        {
          recorded: true,
          categoryLabelId: "old",
          categoryName: "Old name",
          ignored: false,
          confirmed: true,
          counted: false,
        },
      ],
      ["Food"],
    )

    expect(start.choices).toEqual({ CAFE: null })
    const [group] = statementGroups(read, start, ["Food"])
    expect(group).toMatchObject({
      kind: "unplaced",
      toConfirm: 1,
      confirmable: [],
    })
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
      review(
        { MYSTERY: "Gym", TRANSIT: null },
        [lineId(0, 2)],
        // An unplaced line is never sent as confirmed, whatever it was marked.
        [lineId(0, 0), lineId(0, 1)],
      ),
      rows,
    )

    expect(unrecordable).toBe(1)
    expect(request).toEqual({
      kind: "CARD",
      issuer: "Example Bank",
      statementDate: "2026-11-15",
      currency: "SGD",
      lines: [
        {
          lastFour: "1111",
          date: "2026-10-14",
          description: "CAFE 12345",
          amount: 10.1,
          merchantKey: "CAFE",
          categoryLabelId: "food-id",
          categoryName: "Food",
          ignored: false,
          confirmed: true,
          purpose: "SPEND",
        },
        {
          lastFour: "1111",
          date: "2026-10-30",
          description: "TRANSIT 12345",
          amount: 2.2,
          merchantKey: "TRANSIT",
          categoryLabelId: null,
          categoryName: null,
          ignored: false,
          confirmed: false,
          purpose: "SPEND",
        },
        {
          lastFour: "1111",
          date: "2026-11-02",
          description: "CAFE 12345",
          amount: 40,
          merchantKey: "CAFE",
          categoryLabelId: "food-id",
          categoryName: "Food",
          ignored: true,
          confirmed: false,
          purpose: "SPEND",
        },
        {
          lastFour: "2222",
          date: "2026-11-03",
          description: "CAFE 12345",
          amount: -5,
          merchantKey: "CAFE",
          categoryLabelId: "food-id",
          categoryName: "Food",
          ignored: false,
          confirmed: false,
          purpose: "SPEND",
        },
        {
          lastFour: "2222",
          date: "2026-11-04",
          description: "MYSTERY 12345",
          amount: 13,
          merchantKey: "MYSTERY",
          categoryLabelId: "gym-id",
          categoryName: "Gym",
          ignored: false,
          confirmed: false,
          purpose: "SPEND",
        },
      ],
      manual: [],
    })
  })

  it("sends what each manual figure was, by category id, saying nothing of one kept", () => {
    const { request } = statementRecord(
      proposal,
      review({}, [], [], {
        [manualKey("2026-11", "Food")]: "COVER",
        [manualKey("2026-10", "Gym")]: "KEEP",
        [manualKey("2026-11", "Travel")]: "REPLACE",
      }),
      rows,
    )

    expect(request.manual).toEqual([
      { month: "2026-11", categoryLabelId: "food-id", choice: "COVER" },
    ])
  })

  it("leaves a line unplaced when its category is not on the form", () => {
    const { request } = statementRecord(proposal, review(), rows)

    expect(
      request.lines.find((l) => l.description === "TRANSIT 12345"),
    ).toMatchObject({ categoryLabelId: null, categoryName: null })
  })
})

describe("proposalOf", () => {
  it("makes a recorded statement a read: lines by card in first-seen order, refunds as credits", () => {
    expect(
      proposalOf({
        issuer: "Example Bank",
        statementDate: "2026-11-15",
        currency: "SGD",
        lines: [
          {
            lastFour: "2222",
            date: "2026-11-03",
            description: "CAFE 1",
            amount: -5,
            merchantKey: "CAFE",
          },
          {
            lastFour: "1111",
            date: "2026-11-04",
            description: "GYM 2",
            amount: 13.5,
            merchantKey: "GYM",
          },
          {
            lastFour: "2222",
            date: "2026-11-05",
            description: "CAFE 3",
            amount: 7,
            merchantKey: "CAFE",
          },
          {
            lastFour: null,
            date: "2026-11-06",
            description: "SHOP 4",
            amount: 1,
            merchantKey: "SHOP",
          },
        ],
      }),
    ).toEqual({
      issuer: "Example Bank",
      statementDate: "2026-11-15",
      paymentDueDate: null,
      currency: "SGD",
      cards: [
        {
          lastFour: "2222",
          subTotal: null,
          lines: [
            {
              date: "2026-11-03",
              description: "CAFE 1",
              amount: 5,
              credit: true,
              merchantKey: "CAFE",
              merchant: null,
              category: null,
            },
            {
              date: "2026-11-05",
              description: "CAFE 3",
              amount: 7,
              credit: false,
              merchantKey: "CAFE",
              merchant: null,
              category: null,
            },
          ],
        },
        {
          lastFour: "1111",
          subTotal: null,
          lines: [
            {
              date: "2026-11-04",
              description: "GYM 2",
              amount: 13.5,
              credit: false,
              merchantKey: "GYM",
              merchant: null,
              category: null,
            },
          ],
        },
        {
          lastFour: null,
          subTotal: null,
          lines: [
            {
              date: "2026-11-06",
              description: "SHOP 4",
              amount: 1,
              credit: false,
              merchantKey: "SHOP",
              merchant: null,
              category: null,
            },
          ],
        },
      ],
    })
  })
})

describe("unbalancedCards", () => {
  const card = (
    lastFour: string,
    check: Partial<StatementProposal["cards"][number]>,
  ): StatementProposal["cards"][number] => ({
    lastFour,
    subTotal: null,
    lines: [],
    ...check,
  })

  it("gives the cards read above or below their printed total, a card in credit too", () => {
    const cards = [
      card("1111", { total: 61, read: 65.1, difference: 4.1 }),
      card("2222", { total: 0, read: -0.3, difference: -0.3 }),
      card("3333", { total: -5.05, read: -5, difference: 0.05 }),
    ]

    expect(unbalancedCards({ ...proposal, cards })).toEqual(cards)
  })

  it("leaves out a card that agrees, and one with no total to check", () => {
    const cards = [
      card("1111", { total: 61, read: 61, difference: 0 }),
      card("2222", { total: null, read: 61, difference: null }),
      card("3333", {}),
    ]

    expect(unbalancedCards({ ...proposal, cards })).toEqual([])
  })
})
