import type { LeftOut, MoneyValues, Position, Total } from "types/beancounter"
import { GroupBy, ValueIn } from "@components/features/holdings/GroupByOptions"
import {
  calculateHoldings,
  changeOfGroups,
} from "@lib/holdings/calculateHoldings"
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
  makeContract,
  makeGroupTotal,
  makeHoldingGroup,
  makePortfolio,
  makePortfolioBreakdown,
  makePosition,
} from "@test-fixtures/beancounter"
import type { MakeHoldingGroupOptions } from "@test-fixtures/holdings"

const position = (
  code: string,
  moneyValues: Partial<MoneyValues> = {},
): Position =>
  makePosition({
    asset: makeAsset({ id: code, code, name: code }),
    moneyValues,
    buckets: Object.values(ValueIn),
  })
const soldOut = (made: Position): Position => ({
  ...made,
  quantityValues: { ...made.quantityValues, total: 0 },
})
const leftOut = (
  code: string,
  { reason, figures, debt = false }: Omit<Partial<LeftOut>, "code">,
): LeftOut => ({
  assetId: code,
  code,
  name: code,
  reason: reason ?? "NO_PRICE",
  figures,
  debt,
})

describe("the totals of the groups and of the view", () => {
  // None of it is what the holdings add up to: it is shown as it is sent.
  const sent: Partial<Total> = {
    marketValue: 1,
    purchases: 2,
    sales: 3,
    income: 4,
    gain: 5,
    gainOnDay: 6,
    gainOnDayValue: 7,
    gainOnDayPercent: 2.5,
    costValue: 8,
    realisedGain: 9,
    unrealisedGain: 10,
    weight: 0.5,
    irr: 0.17,
    leftOut: [leftOut("GONE", {})],
  }
  const shown = {
    marketValue: 1,
    purchases: 2,
    sales: 3,
    dividends: 4,
    totalGain: 5,
    gainOnDay: 6,
    gainOnDayValue: 7,
    changePercent: 0.025,
    costValue: 8,
    realisedGain: 9,
    unrealisedGain: 10,
    weight: 0.5,
    irr: 0.17,
    leftOut: sent.leftOut,
  }
  const sold = soldOut(position("SOLD", { marketValue: 0, totalGain: 207 }))
  const holdingsOf = (
    hideEmpty: boolean,
    positions = [position("SHARES"), sold],
  ): ReturnType<typeof calculateHoldings> =>
    calculateHoldings(
      makeContract(positions, {
        total: sent,
        groups: {
          Equity: makeGroupTotal(sent, { held: { ...sent, marketValue: 11 } }),
        },
      }),
      hideEmpty,
      ValueIn.PORTFOLIO,
      GroupBy.ASSET_CLASS,
    )

  it("are svc-position's, as in the header, not worked out here", () => {
    const { holdingGroups, viewTotals, totals } = holdingsOf(false)
    expect(viewTotals).toMatchObject(shown)
    expect(holdingGroups.Equity.subTotals.PORTFOLIO).toMatchObject(shown)
    expect(totals).toMatchObject(sent)
  })

  it("leave a hidden sold holding out of its group, not out of the view", () => {
    const { holdingGroups, viewTotals, soldHidden } = holdingsOf(true)
    expect(holdingGroups.Equity.subTotals.PORTFOLIO.marketValue).toBe(11)
    expect(viewTotals.marketValue).toBe(1)
    expect(soldHidden).toBe(1)
  })

  it("hide nothing sold when that is shown", () => {
    expect(holdingsOf(false).soldHidden).toBe(0)
  })

  it("count no hidden holding that adds nothing to them", () => {
    const nothing = {
      marketValue: 0,
      dividends: 0,
      purchases: 900,
      sales: 900,
      realisedGain: 0,
      totalGain: 0,
      gainOnDay: 0,
    }
    const emptied = soldOut({
      ...position("BANK", nothing),
      asset: makeCashAsset(),
    })
    expect(holdingsOf(true, [position("SHARES"), emptied]).soldHidden).toBe(0)
  })

  it("are nothing for an empty portfolio, which is sent none", () => {
    const { viewTotals, totals } = calculateHoldings(
      {
        ...makeContract([], { portfolio: makePortfolio({ currency: SGD }) }),
        totals: {} as never,
      },
      false,
      ValueIn.PORTFOLIO,
      GroupBy.ASSET_CLASS,
    )
    for (const total of [viewTotals, totals])
      expect(total).toMatchObject({ currency: SGD, marketValue: 0 })
  })

  it("are not known for a group that is sent none", () => {
    const { holdingGroups } = calculateHoldings(
      { ...makeContract([position("A")]), groupTotals: undefined as never },
      false,
      ValueIn.PORTFOLIO,
      GroupBy.ASSET_CLASS,
    )
    expect(holdingGroups.Equity.subTotals.PORTFOLIO).toMatchObject({
      currency: USD,
      marketValue: null,
      gainOnDay: null,
    })
  })

  it("are in the base currency where trade currencies differ", () => {
    const contract = makeContract([position("A")], {
      isMixedCurrencies: true,
      groups: {
        Equity: makeGroupTotal({ currency: SGD, marketValue: 80, irr: 0.1 }),
      },
    })
    contract.totals.BASE = {
      ...contract.totals.BASE,
      currency: SGD,
      marketValue: 80,
    }
    const { holdingGroups, viewTotals, totalsIn } = calculateHoldings(
      contract,
      false,
      ValueIn.TRADE,
      GroupBy.ASSET_CLASS,
    )
    expect(totalsIn).toBe(ValueIn.BASE)
    for (const total of [viewTotals, holdingGroups.Equity.subTotals.TRADE])
      expect(total).toMatchObject({ currency: SGD, marketValue: 80 })
    expect(
      transformToAllocationSlices(contract, "category", ValueIn.TRADE),
    ).toMatchObject([{ value: 80, irr: 0.1 }])
  })
})

describe("the change on the day of the groups chosen", () => {
  const group = (
    code: string,
    subTotals: MakeHoldingGroupOptions["subTotals"],
    asset = makeAsset({ id: code, code }),
  ): ReturnType<typeof makeHoldingGroup> =>
    makeHoldingGroup({ positions: [makePosition({ asset })], subTotals })
  const shares = group("SHARES", { gainOnDay: 5 })
  const pension = group("PENSION", {
    gainOnDay: null,
    leftOut: [
      leftOut("PENSION", { reason: "NO_COST", figures: ["GAIN", "CHANGE"] }),
    ],
  })
  const cash = group("USD", { gainOnDay: 0 }, makeCashAsset())
  const changeOf = (
    ...groups: Parameters<typeof changeOfGroups>[0]
  ): number | null => changeOfGroups(groups, ValueIn.PORTFOLIO).gainOnDay

  it("is that of those with a known one, and names what is left out", () => {
    expect(changeOfGroups([shares, pension], ValueIn.PORTFOLIO)).toMatchObject({
      gainOnDay: 5,
      leftOut: [{ code: "PENSION" }],
    })
  })

  it("is not known from cash alone beside one that is not", () => {
    expect(changeOf(cash, pension)).toBeNull()
    expect(changeOf(cash)).toBe(0)
  })

  it("is not known beside one that counts and has none", () => {
    expect(changeOf(shares, group("LISTED", { gainOnDay: null }))).toBeNull()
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
  const account = {
    ...position("NZD", { marketValue: null }),
    asset: makeCashAsset(),
  }
  const owing = {
    ...position("NZD", { marketValue: null }),
    quantityValues: { ...account.quantityValues, total: -500 },
  }
  const owed = [leftOut("NZD", { reason: "NO_RATE", debt: true })]
  const contract = makeContract([position("SHARES"), account], {
    total: { marketValue: null, leftOut: owed },
    groups: {
      Equity: makeGroupTotal({ marketValue: 1_200 }),
      Cash: makeGroupTotal({ marketValue: null, leftOut: owed }),
    },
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
    const [{ weight }] = portfolioWeights(
      Object.fromEntries(
        [position("SHARES", { marketValue: 1_200 }), owing].map((p) => [
          p.asset.code,
          { ...p, portfolioBreakdown: [makePortfolioBreakdown()] },
        ]),
      ),
    )
    expect(weight).toBeNull()
  })
})
