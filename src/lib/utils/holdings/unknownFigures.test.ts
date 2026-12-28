import type { HoldingContract, MoneyValues, Position } from "types/beancounter"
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

  it.each([
    "marketValue",
    "unrealisedGain",
    "gainOnDay",
    "totalGain",
    "weight",
  ] as const)("the %s is not known, never the rest's alone", (key) => {
    expect(group.subTotals.PORTFOLIO[key]).toBeNull()
    expect(viewTotals[key]).toBeNull()
  })

  it("what does not need the price is still summed", () => {
    expect(group.subTotals.PORTFOLIO.costValue).toBe(130)
    expect(viewTotals.costValue).toBe(130)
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

  it("are none of them known when one holding's value is not", () => {
    const rows = portfolioWeights({
      A: held("A", 100, "ONE"),
      B: held("B", null, "TWO"),
    })
    expect(rows.map((r) => r.weight)).toEqual([null, null])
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
