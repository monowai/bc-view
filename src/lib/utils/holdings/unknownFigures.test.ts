import type {
  HoldingContract,
  Holdings,
  MoneyValues,
  Position,
  SubTotalValues,
  Total,
} from "types/beancounter"
import { GroupBy, ValueIn } from "@components/features/holdings/GroupByOptions"
import { calculateHoldings, subTotalOf } from "@lib/holdings/calculateHoldings"
import { gainLeftOut, valueLeftOut } from "@lib/leftOut"
import { sortPositions } from "@lib/holdings/sortHoldings"
import {
  buildAggregateWeightByAssetId,
  portfolioWeights,
} from "@lib/holdings/aggregatedActions"
import {
  slicesTotal,
  transformToAllocationSlices,
} from "@lib/allocation/aggregateHoldings"
import {
  SGD,
  USD,
  makeAsset,
  makeCashAsset,
  makeHoldingGroup,
  makePortfolio,
  makePortfolioBreakdown,
  makePosition,
} from "@test-fixtures/beancounter"

/** What svc-position sends for a holding without a price. */
const NO_PRICE: Partial<MoneyValues> = {
  marketValue: null,
  unrealisedGain: null,
  gainOnDay: null,
  totalGain: null,
  weight: null,
}

const position = (
  code: string,
  moneyValues: Partial<MoneyValues> = {},
): Position =>
  makePosition({
    asset: makeAsset({ id: code, code, name: code }),
    moneyValues,
    buckets: Object.values(ValueIn),
  })

const contractOf = (positions: Position[]): HoldingContract =>
  ({
    portfolio: makePortfolio(),
    asAt: "today",
    positions: Object.fromEntries(positions.map((p) => [p.asset.code, p])),
    totals: {},
  }) as unknown as HoldingContract

describe("totals of holdings when one has no price", () => {
  const { holdingGroups, viewTotals } = calculateHoldings(
    contractOf([
      position("PRICED", { marketValue: 100, costValue: 80 }),
      position("UNPRICED", { ...NO_PRICE, costValue: 50 }),
    ]),
    false,
    ValueIn.PORTFOLIO,
    GroupBy.ASSET_CLASS,
  )
  const [group] = Object.values(holdingGroups)

  it("they are those of the others, cost included, and name it", () => {
    for (const totals of [group.subTotals.PORTFOLIO, viewTotals]) {
      expect(totals.marketValue).toBe(100)
      expect(totals.costValue).toBe(80)
      expect(totals.leftOut.map((item) => item.name)).toEqual(["UNPRICED"])
    }
  })

  it("nothing is known of a group that holds nothing else", () => {
    const { holdingGroups: groups } = calculateHoldings(
      contractOf([position("UNPRICED", { ...NO_PRICE, costValue: 50 })]),
      false,
      ValueIn.PORTFOLIO,
      GroupBy.ASSET_CLASS,
    )
    const [{ subTotals }] = Object.values(groups)
    expect(subTotals.PORTFOLIO.marketValue).toBeNull()
    expect(subTotals.PORTFOLIO.costValue).toBeNull()
  })
})

describe("totals with a pension whose contributions were not recorded", () => {
  const totalOf = (...positions: Position[]): SubTotalValues =>
    calculateHoldings(
      contractOf(positions),
      false,
      ValueIn.PORTFOLIO,
      GroupBy.ASSET_CLASS,
    ).viewTotals
  const pension = position("PENSION", {
    marketValue: 200_000,
    gainOnDay: 0,
    dividends: 0,
    costValue: null,
    purchases: null,
    unrealisedGain: null,
    totalGain: null,
  })
  const shares = position("SHARES", {
    marketValue: 1_200,
    gainOnDay: 5,
    dividends: 10,
    costValue: 1_000,
    purchases: 1_000,
    unrealisedGain: 200,
    totalGain: 200,
  })

  it("count its value, and leave it out of cost and gain by name", () => {
    expect(totalOf(shares, pension)).toMatchObject({
      marketValue: 201_200,
      gainOnDay: 5,
      dividends: 10,
      costValue: 1_000,
      purchases: 1_000,
      unrealisedGain: 200,
      totalGain: 200,
      leftOut: [{ assetId: "PENSION", reason: "NO_COST" }],
    })
  })

  it("are not a cash account whose payments in alone are not known", () => {
    const account = position("ACCOUNT", {
      marketValue: 300,
      costValue: 300,
      purchases: null,
      totalGain: 0,
    })
    account.asset = makeCashAsset()
    expect(totalOf(shares, account)).toMatchObject({
      marketValue: 1_500,
      purchases: 1_000,
      totalGain: 200,
      leftOut: [],
    })
  })

  it("have no gain when nothing else is held", () => {
    expect(totalOf(pension)).toMatchObject({
      marketValue: 200_000,
      totalGain: null,
      purchases: null,
    })
  })

  it("leave out an income that is not known, with the gain it is part of", () => {
    const paid = position("PAID", {
      marketValue: 100,
      dividends: null,
      totalGain: null,
    })
    expect(totalOf(shares, paid)).toMatchObject({
      marketValue: 1_300,
      dividends: 10,
      totalGain: 200,
      leftOut: [{ assetId: "PAID", reason: "NO_COST" }],
    })
  })
})

describe("totals of cash beside a holding that has no figures", () => {
  const inCategory = (id: string, money: Partial<MoneyValues>): Position => ({
    ...position(id, money),
    asset: makeAsset({ id, code: id, assetCategory: { id, name: id } }),
  })
  const cash = (id: string): Position =>
    inCategory(id, {
      marketValue: 500,
      costValue: 500,
      purchases: 700,
      sales: -200,
      dividends: 0,
      unrealisedGain: 0,
      realisedGain: 0,
      totalGain: 0,
      gainOnDay: 0,
    })
  const totalOf = (...positions: Position[]): SubTotalValues =>
    calculateHoldings(
      contractOf(positions),
      false,
      ValueIn.PORTFOLIO,
      GroupBy.ASSET_CLASS,
    ).viewTotals

  it.each(["CASH", "ACCOUNT", "TRADE"])(
    "have no gain or change: a %s balance has none to stand for them",
    (category) => {
      const unpriced = position("UNPRICED", { ...NO_PRICE, dividends: 30 })
      expect(totalOf(cash(category), unpriced)).toMatchObject({
        marketValue: 500,
        costValue: 500,
        totalGain: null,
        unrealisedGain: null,
        realisedGain: null,
        // Earned at the rate of its own day, so it needs no price.
        dividends: 30,
        purchases: null,
        sales: null,
        gainOnDay: null,
      })
    },
  )

  it("have the interest paid on cash as income, which is no gain", () => {
    const interest = inCategory("ACCOUNT", {
      ...cash("ACCOUNT").moneyValues.PORTFOLIO,
      dividends: 400,
    })
    const unpriced = position("UNPRICED", NO_PRICE)
    expect(totalOf(interest, unpriced)).toMatchObject({
      dividends: 400,
      totalGain: null,
      gainOnDay: null,
    })
    expect(totalOf(interest, cash("CASH")).dividends).toBe(400)
  })

  it("have no gain beside one whose cost is not known, whose income counts", () => {
    const uncosted = position("UNCOSTED", {
      marketValue: 100,
      gainOnDay: 3,
      dividends: 30,
      purchases: null,
      unrealisedGain: null,
      totalGain: null,
    })
    expect(totalOf(cash("CASH"), uncosted)).toMatchObject({
      marketValue: 600,
      totalGain: null,
      unrealisedGain: null,
      realisedGain: null,
      purchases: null,
      dividends: 30,
      gainOnDay: 3,
    })
  })

  it("have a gain of nothing when cash is all there is", () => {
    expect(totalOf(cash("CASH"))).toMatchObject({
      totalGain: 0,
      dividends: 0,
      purchases: 0,
      gainOnDay: 0,
    })
  })

  it("count a home valued again today in the change, as it is not cash", () => {
    const home = inCategory("RE", { marketValue: 900, gainOnDay: 40 })
    expect(totalOf(cash("CASH"), home).gainOnDay).toBe(40)
  })
})

describe("the change on the day", () => {
  const totalOf = (...positions: Position[]): SubTotalValues =>
    calculateHoldings(
      contractOf(positions),
      false,
      ValueIn.PORTFOLIO,
      GroupBy.ASSET_CLASS,
    ).viewTotals
  const shares = position("SHARES", { marketValue: 1_200, gainOnDay: 5 })
  // Its balance was stated today: what of the change was paid in is not known.
  const restated = position("PENSION", {
    marketValue: 200_000,
    gainOnDay: null,
    costValue: null,
    purchases: null,
    unrealisedGain: null,
    totalGain: null,
  })

  it("leaves out a pension restated today, and names it", () => {
    expect(totalOf(shares, restated)).toMatchObject({
      marketValue: 201_200,
      gainOnDay: 5,
      gainOnDayLeftOut: [{ assetId: "PENSION", reason: "NO_COST" }],
    })
  })

  it("leaves out one restated with all its payments recorded, by its flag", () => {
    const paidIn = {
      ...position("PENSION", {
        ...restated.moneyValues.PORTFOLIO,
        purchases: 150_000,
        totalGain: 50_000,
      }),
      restatedOnDay: true,
    }
    expect(totalOf(shares, paidIn)).toMatchObject({
      gainOnDay: 5,
      gainOnDayLeftOut: [{ assetId: "PENSION" }],
      leftOut: [],
    })
  })

  it("is not known beside one of unknown cost that only lacks a previous price", () => {
    expect(
      totalOf(shares, { ...restated, restatedOnDay: false }),
    ).toMatchObject({ gainOnDay: null, gainOnDayLeftOut: [] })
  })

  it("is a percentage of the value before it of all but the restated", () => {
    // 1,205 today and 1,200 before: 5 up. A pension of 200,000 is not in it.
    const risen = position("SHARES", { marketValue: 1_205, gainOnDay: 5 })
    expect(totalOf(risen, restated).changePercent).toBeCloseTo(5 / 1_200, 10)
    expect(totalOf(restated).changePercent).toBeNull()
  })

  describe("that svc-position has worked out", () => {
    // Listed, and its price too old to say anything of today.
    const old: Position = {
      ...position("OLD", { marketValue: 300, gainOnDay: null }),
      restatedOnDay: false,
    }
    const sent = (
      figures: Partial<Total> = {},
      view: ValueIn = ValueIn.PORTFOLIO,
      ...positions: Position[]
    ): Holdings =>
      calculateHoldings(
        {
          ...contractOf([shares, old, ...positions]),
          totals: {
            [view]: {
              currency: USD,
              marketValue: 1_500,
              gain: 0,
              gainOnDay: 708.48,
              gainOnDayValue: 1_200,
              gainOnDayPercent: 2.5,
              leftOut: [
                {
                  assetId: "OLD",
                  code: "OLD",
                  name: "OLD",
                  reason: "NO_COST",
                  debt: false,
                },
              ],
              ...figures,
            },
          } as unknown as HoldingContract["totals"],
        },
        false,
        view,
        GroupBy.ASSET_CLASS,
      )

    it("is that one, and names the share with an older price", () => {
      expect(sent().viewTotals).toMatchObject({
        gainOnDay: 708.48,
        changePercent: 0.025,
        gainOnDayLeftOut: [{ assetId: "OLD", reason: "NO_CHANGE" }],
        marketValue: 1_500,
      })
    })

    it("leaves the same share out of its group's", () => {
      const [group] = Object.values(sent().holdingGroups)
      expect(group.subTotals.PORTFOLIO).toMatchObject({
        gainOnDay: 5,
        gainOnDayLeftOut: [{ assetId: "OLD" }],
      })
    })

    it("does not name that share at the value or the gain, which count it", () => {
      const { totals, viewTotals } = sent()
      for (const { leftOut } of [totals, viewTotals]) {
        expect(gainLeftOut(leftOut)).toEqual([])
        expect(valueLeftOut(leftOut)).toEqual([])
      }
    })

    it("is not known when that one is not", () => {
      expect(
        sent({ gainOnDay: null, gainOnDayPercent: null }).viewTotals,
      ).toMatchObject({ gainOnDay: null, changePercent: null })
    })

    it("is worked out here in trade currency, where it sends none", () => {
      expect(sent({ gainOnDay: 0 }, ValueIn.TRADE).viewTotals).toMatchObject({
        gainOnDay: 5,
        gainOnDayLeftOut: [{ assetId: "OLD" }],
      })
    })

    it("is worked out here for an older service, which counts it as 0", () => {
      expect(
        sent({ gainOnDay: 0, gainOnDayValue: undefined }).viewTotals.gainOnDay,
      ).toBe(5)
    })
  })

  it("is not known when nothing else is held", () => {
    expect(totalOf(restated).gainOnDay).toBeNull()
  })

  it("is not known from shares sold out of alone", () => {
    const sold = {
      ...position("SOLD", { marketValue: 0, gainOnDay: 0 }),
      quantityValues: { ...shares.quantityValues, total: 0 },
    }
    expect(totalOf(sold, restated).gainOnDay).toBeNull()
  })

  it("is not known when a holding that counts has no previous price", () => {
    const listed = position("LISTED", { marketValue: 50, gainOnDay: null })
    expect(totalOf(shares, listed)).toMatchObject({
      gainOnDay: null,
      gainOnDayLeftOut: [],
    })
  })

  it("names a pension not restated today in the gain only", () => {
    const pension = position("PENSION", {
      ...restated.moneyValues.PORTFOLIO,
      gainOnDay: 0,
    })
    expect(totalOf(shares, pension)).toMatchObject({
      gainOnDay: 5,
      gainOnDayLeftOut: [],
      leftOut: [{ assetId: "PENSION" }],
    })
  })
})

describe("weights", () => {
  const inViews = (
    code: string,
    values: Partial<Record<ValueIn, number | null>>,
    weights: Partial<Record<ValueIn, number | null>> = {},
  ): Position => {
    const made = position(code)
    const moneyValues = Object.fromEntries(
      Object.values(ValueIn).map((view) => [
        view,
        {
          ...made.moneyValues[view],
          weight: weights[view] ?? null,
          marketValue: values[view] ?? null,
          currency: view === ValueIn.BASE ? SGD : USD,
        },
      ]),
    ) as Position["moneyValues"]
    return { ...made, moneyValues }
  }
  // Each view leaves out other holdings, so svc-position weighs it by itself.
  const contract = contractOf([
    inViews(
      "BOTH",
      { TRADE: 10, BASE: 20, PORTFOLIO: 30 },
      { TRADE: 0.25, BASE: 0.25, PORTFOLIO: 0.2 },
    ),
    inViews("BASE_ONLY", { TRADE: 100, BASE: 60 }, { TRADE: 0.75, BASE: 0.75 }),
    inViews(
      "PORTFOLIO_ONLY",
      { TRADE: 1_000, PORTFOLIO: 90 },
      { PORTFOLIO: 0.8 },
    ),
  ])
  const holdingsIn = (
    valueIn: ValueIn,
    of: HoldingContract = contract,
  ): ReturnType<typeof calculateHoldings> =>
    calculateHoldings(of, false, valueIn, GroupBy.ASSET_CLASS)
  const weightsIn = (
    valueIn: ValueIn,
    of: HoldingContract = contract,
  ): Record<string, number | null> =>
    Object.fromEntries(
      Object.values(holdingsIn(valueIn, of).holdingGroups)
        .flatMap(({ positions }) => positions)
        .map((p) => [p.asset.code, p.moneyValues[valueIn].weight]),
    )

  it("are those svc-position sends, never worked out here", () => {
    expect(weightsIn(ValueIn.PORTFOLIO)).toEqual({
      BOTH: 0.2,
      BASE_ONLY: null,
      PORTFOLIO_ONLY: 0.8,
    })
    expect(weightsIn(ValueIn.BASE)).toEqual({
      BOTH: 0.25,
      BASE_ONLY: 0.75,
      PORTFOLIO_ONLY: null,
    })
  })

  it("add up to those of a group and of the whole", () => {
    for (const view of Object.values(ValueIn)) {
      const { holdingGroups, viewTotals } = holdingsIn(view)
      expect(holdingGroups.Equity.subTotals[view].weight).toBe(1)
      expect(viewTotals.weight).toBe(1)
    }
  })

  it("are one figure in every view, whatever a view's rates make of the values", () => {
    const sameWeight = { TRADE: 0.4, BASE: 0.4, PORTFOLIO: 0.4 }
    const one = contractOf([
      inViews("A", { TRADE: 5, BASE: 40, PORTFOLIO: 41 }, sameWeight),
    ])
    for (const view of Object.values(ValueIn)) {
      expect(weightsIn(view, one)).toEqual({ A: 0.4 })
      expect(holdingsIn(view, one).viewTotals.weight).toBe(0.4)
    }
  })

  it("are not known where only what was sold has one", () => {
    const sold = inViews("SOLD", { PORTFOLIO: 0 }, { PORTFOLIO: 0 })
    const held = contractOf([
      { ...sold, quantityValues: { ...sold.quantityValues, total: 0 } },
      inViews("UNPRICED", {}),
    ])
    expect(holdingsIn(ValueIn.PORTFOLIO, held).viewTotals.weight).toBeNull()
  })

  it("go with totals in the base currency where trade currencies differ", () => {
    const mixed = {
      ...contract,
      portfolio: makePortfolio({ base: SGD }),
      isMixedCurrencies: true,
      totals: { TRADE: { currency: SGD }, BASE: { currency: SGD } },
      groupReturns: {
        ASSET_CLASS: { Equity: { TRADE: 0.5, BASE: 0.1, PORTFOLIO: 0.2 } },
      },
    } as unknown as HoldingContract
    const { holdingGroups, viewTotals, totalsIn } = holdingsIn(
      ValueIn.TRADE,
      mixed,
    )
    expect(totalsIn).toBe(ValueIn.BASE)
    for (const totals of [viewTotals, holdingGroups.Equity.subTotals.TRADE]) {
      expect(totals).toMatchObject({
        currency: SGD,
        marketValue: 80,
        leftOut: [{ assetId: "PORTFOLIO_ONLY", reason: "NO_RATE" }],
      })
    }
    expect(holdingGroups.Equity.subTotals.TRADE.irr).toBe(0.1)
    expect(
      transformToAllocationSlices(mixed, "category", ValueIn.TRADE),
    ).toMatchObject([{ value: 80, irr: 0.1 }])
  })

  it("stay in the trade currency when there is one", () => {
    const { viewTotals, totalsIn } = holdingsIn(ValueIn.TRADE)
    expect(totalsIn).toBe(ValueIn.TRADE)
    expect(viewTotals.marketValue).toBe(1_110)
  })
})

describe("sorting holdings by a figure one of them does not have", () => {
  const group = makeHoldingGroup({
    positions: [
      position("LOSS", { totalGain: -5 }),
      position("UNKNOWN", { totalGain: null }),
      position("GAIN", { totalGain: 5 }),
    ],
  })
  const order = (direction: "asc" | "desc"): string[] =>
    sortPositions(
      group,
      { key: "totalGain", direction },
      ValueIn.PORTFOLIO,
    ).positions.map((p) => p.asset.code)

  it("puts it last both ways, not between a loss and a gain", () => {
    expect(order("asc")).toEqual(["LOSS", "GAIN", "UNKNOWN"])
    expect(order("desc")).toEqual(["GAIN", "LOSS", "UNKNOWN"])
  })
})

describe("weights over several portfolios", () => {
  const held = (
    code: string,
    marketValue: number | null,
    portfolioId: string,
  ): Position => ({
    ...position(code, { marketValue }),
    quantityValues: { ...position(code).quantityValues, total: 1 },
    portfolioBreakdown: [
      makePortfolioBreakdown({
        portfolioId,
        portfolioCode: portfolioId,
        quantity: 1,
      }),
    ],
  })

  it("are of the known part, and none for a portfolio that has none", () => {
    const rows = portfolioWeights({
      A: held("A", 75, "ONE"),
      B: held("B", 25, "TWO"),
      C: held("C", null, "TWO"),
      D: held("D", null, "THREE"),
    })
    expect(rows.map((r) => [r.portfolioId, r.weight])).toEqual([
      ["ONE", 75],
      ["TWO", 25],
      ["THREE", null],
    ])
  })

  it("leaves a weight that is not known out of the lookup", () => {
    const group = makeHoldingGroup({
      positions: [position("A", { weight: null })],
    })
    expect(
      buildAggregateWeightByAssetId({ g: group }, ValueIn.PORTFOLIO).size,
    ).toBe(0)
  })
})

describe("holdings with an overdrawn account that has no exchange rate", () => {
  const account = position("NZD", { marketValue: -500, weight: null })
  const contract = contractOf([
    position("SHARES", {
      marketValue: 1_200,
      totalGain: 200,
      gainOnDay: 5,
      weight: null,
    }),
    {
      ...account,
      moneyValues: {
        ...account.moneyValues,
        PORTFOLIO: { ...account.moneyValues.PORTFOLIO, marketValue: null },
      },
      asset: {
        ...account.asset,
        assetCategory: { id: "CASH", name: "Cash" },
      },
    },
  ])

  it("have no total, and the gain of the others", () => {
    const { holdingGroups, viewTotals } = calculateHoldings(
      contract,
      false,
      ValueIn.PORTFOLIO,
      GroupBy.ASSET_CLASS,
    )
    expect(viewTotals).toMatchObject({
      marketValue: null,
      weight: null,
      changePercent: null,
      totalGain: 200,
      gainOnDay: 5,
      leftOut: [{ code: "NZD", reason: "NO_RATE", debt: true }],
    })
    // Its own group has no subtotal; another keeps its own, without a weight.
    expect(holdingGroups.Cash.subTotals.PORTFOLIO.marketValue).toBeNull()
    expect(holdingGroups.Equity.subTotals.PORTFOLIO).toMatchObject({
      marketValue: 1_200,
      weight: null,
    })
  })

  it("keep their total in a view that can convert it", () => {
    const { viewTotals } = calculateHoldings(
      contract,
      false,
      ValueIn.BASE,
      GroupBy.ASSET_CLASS,
    )
    expect(viewTotals.marketValue).toBe(700)
  })

  it("have no shares in an allocation", () => {
    const slices = transformToAllocationSlices(
      contract,
      "category",
      ValueIn.PORTFOLIO,
    )
    expect(slices).toMatchObject([
      { key: "Equity", value: 1_200, percentage: null },
      { key: "Cash", value: null, percentage: null, leftOut: [{ debt: true }] },
    ])
    expect(slicesTotal(slices)).toBeNull()
  })

  it("give no portfolio a share", () => {
    const heldIn = (positions: Position[]): Record<string, Position> =>
      Object.fromEntries(
        positions.map((p) => [
          p.asset.code,
          { ...p, portfolioBreakdown: [makePortfolioBreakdown()] },
        ]),
      )
    const [{ weight }] = portfolioWeights(
      heldIn(Object.values(contract.positions)),
    )
    expect(weight).toBeNull()
  })
})

describe("the total beside its groups", () => {
  const sector = (made: Position, name: string): Position => ({
    ...made,
    asset: { ...made.asset, sector: name },
  })
  const soldOut = (made: Position): Position => ({
    ...made,
    quantityValues: { ...made.quantityValues, total: 0 },
  })
  const shares = sector(
    position("SHARES", {
      marketValue: 1_200,
      purchases: 1_000,
      sales: 0,
      dividends: 10,
      costValue: 1_000,
      realisedGain: 0,
      unrealisedGain: 200,
      totalGain: 210,
    }),
    "Tech",
  )
  // What was paid in is known, and what came back is not.
  const pension = sector(
    position("PENSION", {
      marketValue: 5_000,
      purchases: 3_000,
      sales: null,
      dividends: 0,
      costValue: 3_000,
      realisedGain: null,
      unrealisedGain: 2_000,
      totalGain: null,
    }),
    "Tech",
  )
  const fund = sector(
    position("FUND", {
      marketValue: 500,
      purchases: 400,
      sales: 100,
      dividends: 5,
      costValue: 320,
      realisedGain: 20,
      unrealisedGain: 180,
      totalGain: 205,
    }),
    "Energy",
  )
  const sold = soldOut(
    sector(
      position("SOLD", {
        marketValue: 0,
        purchases: 700,
        sales: 900,
        dividends: 7,
        costValue: 0,
        realisedGain: 200,
        unrealisedGain: 0,
        totalGain: 207,
        gainOnDay: 0,
      }),
      "Energy",
    ),
  )
  const contract = contractOf([shares, pension, fund, sold])
  // By svc-position's rules, over all four.
  const sent = {
    currency: USD,
    marketValue: 6_700,
    purchases: 5_100,
    sales: 1_000,
    cash: 0,
    income: 22,
    gain: 622,
    irr: null,
    leftOut: [
      {
        assetId: "PENSION",
        code: "PENSION",
        name: "PENSION",
        reason: "NO_COST",
      },
    ],
  }
  const holdingsOf = (
    from: HoldingContract,
    total?: object,
    hideEmpty = true,
  ): Holdings =>
    calculateHoldings(
      {
        ...from,
        totals: (total
          ? { PORTFOLIO: total }
          : {}) as unknown as HoldingContract["totals"],
      },
      hideEmpty,
      ValueIn.PORTFOLIO,
      GroupBy.SECTOR,
    )
  const FIGURES = [
    "marketValue",
    "purchases",
    "sales",
    "dividends",
    "costValue",
    "realisedGain",
    "unrealisedGain",
    "totalGain",
  ] as const

  it("is what they come to together with the holding sold and hidden", () => {
    const { holdingGroups, viewTotals, soldHidden } = holdingsOf(contract, sent)
    const parts = [
      ...Object.values(holdingGroups).map((g) => g.subTotals.PORTFOLIO),
      subTotalOf([sold], ValueIn.PORTFOLIO, USD),
    ]
    expect(parts).toHaveLength(3)
    for (const figure of FIGURES) {
      const sum = parts.reduce((total, part) => total + part[figure]!, 0)
      expect([figure, viewTotals[figure]]).toEqual([figure, sum])
    }
    expect(viewTotals).toMatchObject({
      marketValue: 6_700,
      purchases: 5_100,
      totalGain: 622,
      leftOut: [{ assetId: "PENSION", reason: "NO_COST" }],
    })
    expect(soldHidden).toBe(1)
  })

  it("is svc-position's, as in the header, not one worked out here", () => {
    const other = {
      marketValue: 1,
      purchases: 2,
      sales: 3,
      income: 4,
      gain: 5,
    }
    expect(
      holdingsOf(contract, { ...sent, ...other }).viewTotals,
    ).toMatchObject({
      marketValue: 1,
      purchases: 2,
      sales: 3,
      dividends: 4,
      totalGain: 5,
    })
  })

  it("is worked out here when none is sent, and the header shows the same", () => {
    const { totals, viewTotals } = holdingsOf(contract)
    const { leftOut, ...figures } = sent
    expect(totals).toMatchObject(figures)
    expect(viewTotals).toMatchObject({ marketValue: 6_700, totalGain: 622 })
    expect(viewTotals.leftOut).toMatchObject(leftOut)
  })

  it("hides nothing sold when that is shown", () => {
    expect(holdingsOf(contract, sent, false).soldHidden).toBe(0)
  })

  it("counts no hidden holding that adds nothing to it", () => {
    const emptied = soldOut({
      ...position("BANK", {
        marketValue: 0,
        purchases: 900,
        sales: 900,
        dividends: 0,
        costValue: 0,
        realisedGain: 0,
        unrealisedGain: 0,
        totalGain: 0,
        gainOnDay: 0,
      }),
      asset: makeCashAsset(),
    })
    expect(holdingsOf(contractOf([shares, emptied])).soldHidden).toBe(0)
  })

  it("has the income of a holding without a price, and so has its group", () => {
    const { holdingGroups, viewTotals } = holdingsOf(
      contractOf([
        shares,
        sector(position("UNPRICED", { ...NO_PRICE, dividends: 30 }), "Tech"),
      ]),
    )
    expect(viewTotals.dividends).toBe(40)
    expect(holdingGroups.Tech.subTotals.PORTFOLIO.dividends).toBe(40)
  })
})
