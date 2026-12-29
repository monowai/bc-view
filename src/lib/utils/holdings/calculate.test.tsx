import {
  HoldingContract,
  HoldingGroup,
  Holdings,
  Position,
} from "types/beancounter"
import * as path from "node:path"
import * as fs from "node:fs"
import { GroupBy, ValueIn } from "@components/features/holdings/GroupByOptions"
import { calculateHoldings } from "@lib/holdings/calculateHoldings"
import { describe, expect, it } from "@jest/globals"
import { makePosition } from "@test-fixtures/beancounter"

const dataPath = path.resolve(__dirname, "./__fixtures__/test-holdings.json")
const data = fs.readFileSync(dataPath, "utf-8")

function validateTotals(result: Holdings): void {
  const totalGain = 1033.85
  expect(result.totals.gain).toEqual(totalGain)
}

function validateEtfGains(etfs: HoldingGroup): void {
  const expectedGain = 107.69
  expect(etfs.subTotals[ValueIn.PORTFOLIO].unrealisedGain).toEqual(expectedGain)
  expect(etfs.subTotals[ValueIn.BASE].unrealisedGain).toEqual(expectedGain)
  expect(etfs.subTotals[ValueIn.TRADE].unrealisedGain).toEqual(expectedGain)
}

describe("calculate function", () => {
  const mockContract: HoldingContract = JSON.parse(data).data
  const valueIn = ValueIn.PORTFOLIO
  const groupBy = GroupBy.ASSET_CLASS

  it("including all exited positions should compute sub totals", () => {
    const hideEmpty = false

    const holdings = calculateHoldings(
      mockContract,
      hideEmpty,
      valueIn,
      groupBy,
    )
    expect(holdings.portfolio).toEqual(mockContract.portfolio)
    expect(holdings.holdingGroups["Cash"].positions.length).toEqual(1)
    const equities = holdings.holdingGroups["Equity"]
    expect(equities.positions.length).toEqual(2)
    expect(equities.subTotals[ValueIn.PORTFOLIO].costValue).toEqual(3701.0)
    expect(equities.subTotals[ValueIn.TRADE].costValue).toEqual(3701.0)
    expect(equities.subTotals[ValueIn.BASE].costValue).toEqual(3701.0)
    // ETF category is now mapped from "Exchange Traded Fund" to "ETF" via report categories
    const etfs = holdings.holdingGroups["ETF"]
    expect(etfs.positions.length).toEqual(2)
    validateEtfGains(etfs)
    validateTotals(holdings)
  })

  it("should compute totals when showing exited positions", () => {
    const hideEmpty = true

    const result = calculateHoldings(mockContract, hideEmpty, valueIn, groupBy)
    expect(result.holdingGroups["Cash"].positions.length).toEqual(1)
    const equities = result.holdingGroups["Equity"]
    expect(equities.positions.length).toEqual(2)
    // ETF category is now mapped from "Exchange Traded Fund" to "ETF" via report categories
    const etfs = result.holdingGroups["ETF"]
    expect(etfs.positions.length).toEqual(1)
    validateEtfGains(etfs)
    validateTotals(result)
  })

  it("calculate all sub-totals when hiding exited positions", () => {
    const hideEmpty = false

    const result = calculateHoldings(mockContract, hideEmpty, valueIn, groupBy)
    expect(result.viewTotals.marketValue).toEqual(11033.85)
    expect(result.viewTotals.gainOnDay).toEqual(118.83)

    expect(result.viewTotals.realisedGain).toEqual(-224.67)
  })
  it("calculate all sub-totals when showing exited positions", () => {
    const hideEmpty = true

    const result = calculateHoldings(mockContract, hideEmpty, valueIn, groupBy)
    expect(result.viewTotals.marketValue).toEqual(11033.85)
    expect(result.viewTotals.gainOnDay).toEqual(118.83)
    // With the one that was sold, as the gain beside it has it.
    expect(result.viewTotals.realisedGain).toEqual(-224.67)
    expect(result.soldHidden).toBe(1)
  })
})

describe("units bought today at a price that did not change", () => {
  it("count what they gained or lost against the price paid", () => {
    // 30 bought for 20,000 at a price of 480 all day.
    const bought = makePosition({
      moneyValues: {
        marketValue: 14_400,
        costValue: 20_000,
        gainOnDay: -5_600,
      },
      price: 480,
      buckets: Object.values(ValueIn),
    })
    const { holdingGroups, viewTotals } = calculateHoldings(
      {
        ...(JSON.parse(data).data as HoldingContract),
        positions: { BOUGHT: bought },
      },
      false,
      ValueIn.PORTFOLIO,
      GroupBy.ASSET_CLASS,
    )
    const [group] = Object.values(holdingGroups)
    expect(group.subTotals.PORTFOLIO.gainOnDay).toBe(-5_600)
    expect(viewTotals.gainOnDay).toBe(-5_600)
  })
})

describe("a holding whose gain is not known", () => {
  it("is left out of the gain of its group and of the view, in that view only", () => {
    // No totals are sent, so the view's are worked out of the holdings.
    const contract: HoldingContract = { ...JSON.parse(data).data, totals: {} }
    const etf = Object.values(contract.positions as object).find(
      (p: Position) => p.asset.assetCategory.name === "Exchange Traded Fund",
    ) as Position
    const totalsOf = (): ReturnType<typeof calculateHoldings> =>
      calculateHoldings(contract, false, ValueIn.PORTFOLIO, GroupBy.ASSET_CLASS)
    const complete = totalsOf()
    const gain = etf.moneyValues[ValueIn.PORTFOLIO].totalGain ?? 0
    etf.moneyValues[ValueIn.PORTFOLIO].totalGain = null
    const { holdingGroups, viewTotals } = totalsOf()
    const named = [
      expect.objectContaining({ code: etf.asset.code, reason: "NO_COST" }),
    ]

    expect(holdingGroups["ETF"].subTotals.PORTFOLIO.leftOut).toEqual(named)
    expect(holdingGroups["ETF"].subTotals.BASE).toEqual(
      complete.holdingGroups["ETF"].subTotals.BASE,
    )
    expect(viewTotals.marketValue).toBe(complete.viewTotals.marketValue)
    expect(viewTotals.totalGain).toBeCloseTo(
      (complete.viewTotals.totalGain ?? 0) - gain,
    )
    expect(viewTotals.leftOut).toEqual(named)
  })
})

describe("Weighted IRR calculation", () => {
  const mockContract: HoldingContract = JSON.parse(data).data
  const valueIn = ValueIn.PORTFOLIO
  const groupBy = GroupBy.ASSET_CLASS
  const hideEmpty = false

  describe("group returns", () => {
    // Worked out by svc-position. The holdings' own IRRs average to 29%.
    const contract: HoldingContract = {
      ...mockContract,
      groupReturns: {
        ASSET_CLASS: {
          Equity: { PORTFOLIO: 0.41, BASE: 0.42, TRADE: null },
          ETF: { PORTFOLIO: -0.05, BASE: -0.06, TRADE: -0.05 },
        },
        MARKET: { NYSE: { PORTFOLIO: 0.5, BASE: 0.5, TRADE: 0.5 } },
      },
    }

    it("should show each group the return svc-position gives it", () => {
      const { holdingGroups } = calculateHoldings(
        contract,
        hideEmpty,
        valueIn,
        groupBy,
      )
      const irrs = (group: string): (number | null)[] =>
        [ValueIn.PORTFOLIO, ValueIn.BASE, ValueIn.TRADE].map(
          (view) => holdingGroups[group].subTotals[view].irr,
        )

      expect(irrs("Equity")).toEqual([0.41, 0.42, null])
      expect(irrs("ETF")).toEqual([-0.05, -0.06, -0.05])
      expect(irrs("Cash")).toEqual([null, null, null])
    })

    it("should give the whole view the portfolio's own return", () => {
      const totals = {
        ...contract.totals,
        [valueIn]: { ...contract.totals[valueIn], irr: 0.17 },
      }
      const holdings = calculateHoldings(
        { ...contract, totals },
        hideEmpty,
        valueIn,
        groupBy,
      )

      expect(holdings.viewTotals.irr).toEqual(0.17)
    })

    it("should have no group return when svc-position sends none", () => {
      const holdings = calculateHoldings(
        mockContract,
        hideEmpty,
        valueIn,
        groupBy,
      )

      expect(holdings.holdingGroups["Equity"].subTotals[valueIn].irr).toBeNull()
    })
  })
})

describe("Cash grouping behavior", () => {
  const mockContract: HoldingContract = JSON.parse(data).data
  const valueIn = ValueIn.PORTFOLIO
  const hideEmpty = false

  it("should group Cash by currency code when grouping by MARKET_CURRENCY", () => {
    const holdings = calculateHoldings(
      mockContract,
      hideEmpty,
      valueIn,
      GroupBy.MARKET_CURRENCY,
    )

    // Cash (USD) should be grouped under "USD" (the asset code), not the market's currency
    expect(holdings.holdingGroups["USD"]).toBeDefined()
    expect(
      holdings.holdingGroups["USD"].positions.length,
    ).toBeGreaterThanOrEqual(1)

    // Verify the Cash position is in the USD group
    const cashPosition = holdings.holdingGroups["USD"].positions.find(
      (p) => p.asset.assetCategory.id === "CASH",
    )
    expect(cashPosition).toBeDefined()
    expect(cashPosition?.asset.code).toEqual("USD")
  })

  it("should group Cash by market when grouping by MARKET", () => {
    const holdings = calculateHoldings(
      mockContract,
      hideEmpty,
      valueIn,
      GroupBy.MARKET,
    )

    // Cash should be grouped under "CASH" market
    expect(holdings.holdingGroups["CASH"]).toBeDefined()
    expect(holdings.holdingGroups["CASH"].positions.length).toEqual(1)

    // Verify the Cash position is in the CASH market group
    const cashPosition = holdings.holdingGroups["CASH"].positions[0]
    expect(cashPosition.asset.assetCategory.id).toEqual("CASH")
    expect(cashPosition.asset.market.code).toEqual("CASH")
  })

  it("should group Equities by trade currency when grouping by MARKET_CURRENCY", () => {
    const holdings = calculateHoldings(
      mockContract,
      hideEmpty,
      valueIn,
      GroupBy.MARKET_CURRENCY,
    )

    // Equities should be grouped under "USD" (their trade currency)
    expect(holdings.holdingGroups["USD"]).toBeDefined()

    // Find equity positions in USD group
    const equityPositions = holdings.holdingGroups["USD"].positions.filter(
      (p) => p.asset.assetCategory.id === "EQUITY",
    )
    expect(equityPositions.length).toEqual(2) // BKNG and MCD
  })

  it("should group Equities by market when grouping by MARKET", () => {
    const holdings = calculateHoldings(
      mockContract,
      hideEmpty,
      valueIn,
      GroupBy.MARKET,
    )

    // Equities on US market should be grouped under "US"
    expect(holdings.holdingGroups["US"]).toBeDefined()

    // Find equity positions in US group
    const equityPositions = holdings.holdingGroups["US"].positions.filter(
      (p) => p.asset.assetCategory.id === "EQUITY",
    )
    expect(equityPositions.length).toEqual(2) // BKNG and MCD
  })

  it("should group ACCOUNT/TRADE assets under CASH market regardless of market.code", () => {
    // Bank/trade accounts use the PRIVATE market in the backend, but for MARKET
    // grouping users expect them to sit alongside cash currencies, not under PRIVATE.
    const contractWithAccount: HoldingContract = JSON.parse(data).data
    const cashTemplate = contractWithAccount.positions["USD:CASH"]
    contractWithAccount.positions["BANK:PRIVATE"] = {
      ...cashTemplate,
      asset: {
        ...cashTemplate.asset,
        code: "user.BANK",
        id: "bank-account-id",
        name: "Bank Account",
        market: { ...cashTemplate.asset.market, code: "PRIVATE" },
        assetCategory: { id: "ACCOUNT", name: "Bank Account" },
      },
    } as unknown as Position
    contractWithAccount.positions["IBKR:PRIVATE"] = {
      ...cashTemplate,
      asset: {
        ...cashTemplate.asset,
        code: "user.IBKR",
        id: "trade-account-id",
        name: "Trade Account",
        market: { ...cashTemplate.asset.market, code: "PRIVATE" },
        assetCategory: { id: "TRADE", name: "Trade Account" },
      },
    } as unknown as Position

    const holdings = calculateHoldings(
      contractWithAccount,
      hideEmpty,
      valueIn,
      GroupBy.MARKET,
    )

    expect(holdings.holdingGroups["CASH"]).toBeDefined()
    const cashCategories = holdings.holdingGroups["CASH"].positions.map(
      (p) => p.asset.assetCategory.id,
    )
    expect(cashCategories).toEqual(
      expect.arrayContaining(["CASH", "ACCOUNT", "TRADE"]),
    )
    expect(holdings.holdingGroups["PRIVATE"]).toBeUndefined()
  })

  it("should group by the server's cashLike flag when grouping by MARKET", () => {
    // svc-data owns which assets are cash-like; a category bc-view does not
    // know still lands under CASH when the server flags it.
    const contract: HoldingContract = JSON.parse(data).data
    const cashTemplate = contract.positions["USD:CASH"]
    contract.positions["WALLET:PRIVATE"] = {
      ...cashTemplate,
      asset: {
        ...cashTemplate.asset,
        code: "user.WALLET",
        id: "wallet-id",
        name: "Wallet",
        market: { ...cashTemplate.asset.market, code: "PRIVATE" },
        assetCategory: { id: "WALLET", name: "Wallet" },
        cashLike: true,
      },
    } as unknown as Position

    const holdings = calculateHoldings(
      contract,
      hideEmpty,
      valueIn,
      GroupBy.MARKET,
    )

    const cashCodes = holdings.holdingGroups["CASH"].positions.map(
      (p) => p.asset.code,
    )
    expect(cashCodes).toContain("user.WALLET")
    expect(holdings.holdingGroups["PRIVATE"]).toBeUndefined()
  })
})

describe("hideEmpty filtering for ACCOUNT assets", () => {
  const valueIn = ValueIn.PORTFOLIO
  const groupBy = GroupBy.ASSET_CLASS

  function buildContractWithZeroBalanceAccount(): HoldingContract {
    const contract: HoldingContract = JSON.parse(data).data
    const cashTemplate = contract.positions["USD:CASH"]
    contract.positions["BANK:PRIVATE"] = {
      ...cashTemplate,
      asset: {
        ...cashTemplate.asset,
        code: "user.BANK",
        id: "bank-account-id",
        name: "Bank Account",
        market: { ...cashTemplate.asset.market, code: "PRIVATE" },
        assetCategory: { id: "ACCOUNT", name: "Bank Account" },
      },
      quantityValues: {
        ...cashTemplate.quantityValues,
        total: 0,
      },
    } as unknown as Position
    return contract
  }

  function accountPositionsIn(result: Holdings): Position[] {
    return Object.values(result.holdingGroups)
      .flatMap((group) => group.positions)
      .filter((p) => p.asset.assetCategory.id === "ACCOUNT")
  }

  it("excludes a zero-balance ACCOUNT position when hideEmpty is true", () => {
    const contract = buildContractWithZeroBalanceAccount()
    const result = calculateHoldings(contract, true, valueIn, groupBy)
    expect(accountPositionsIn(result).length).toEqual(0)
  })

  it("includes a zero-balance ACCOUNT position when hideEmpty is false", () => {
    const contract = buildContractWithZeroBalanceAccount()
    const result = calculateHoldings(contract, false, valueIn, groupBy)
    expect(accountPositionsIn(result).length).toEqual(1)
  })
})
