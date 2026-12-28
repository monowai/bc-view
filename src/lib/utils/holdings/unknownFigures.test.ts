import type {
  HoldingContract,
  MoneyValues,
  Position,
  SubTotalValues,
} from "types/beancounter"
import { GroupBy, ValueIn } from "@components/features/holdings/GroupByOptions"
import { calculateHoldings } from "@lib/holdings/calculateHoldings"
import { sortPositions } from "@lib/holdings/sortHoldings"
import {
  buildAggregateWeightByAssetId,
  portfolioWeights,
} from "@lib/holdings/aggregatedActions"
import {
  makeAsset,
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
