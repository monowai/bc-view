import { HoldingContract } from "types/beancounter"
import { ValueIn } from "@components/features/holdings/GroupByOptions"
import {
  transformToAllocationSlices,
  transformFxAllocationSlices,
} from "./aggregateHoldings"
import { sumKnown } from "@lib/known"
import { knownTotal } from "@lib/leftOut"
import testHoldings from "../holdings/__fixtures__/test-holdings.json"

describe("transformToAllocationSlices", () => {
  const holdingContract = testHoldings.data as unknown as HoldingContract

  describe("grouping by category", () => {
    it("should aggregate positions by report category", () => {
      const result = transformToAllocationSlices(
        holdingContract,
        "category",
        ValueIn.PORTFOLIO,
      )

      // Should have 3 report categories: Equity, ETF, Cash
      expect(result.length).toBe(3)

      const categories = result.map((s) => s.key)
      expect(categories).toContain("Equity")
      expect(categories).toContain("ETF") // Mapped from "Exchange Traded Fund"
      expect(categories).toContain("Cash")
    })

    it("should sum market values correctly per category", () => {
      const result = transformToAllocationSlices(
        holdingContract,
        "category",
        ValueIn.PORTFOLIO,
      )

      // Equity: BKNG (3780.03) + MCD (1071.8) = 4851.83
      const equity = result.find((s) => s.key === "Equity")
      expect(equity?.value).toBeCloseTo(4851.83, 2)

      // ETF: QQQ (441.02) + SMH (0) = 441.02
      const etf = result.find((s) => s.key === "ETF")
      expect(etf?.value).toBeCloseTo(441.02, 2)

      // Cash: USD (5741.0)
      const cash = result.find((s) => s.key === "Cash")
      expect(cash?.value).toBeCloseTo(5741.0, 2)
    })

    it("should calculate percentages correctly", () => {
      const result = transformToAllocationSlices(
        holdingContract,
        "category",
        ValueIn.PORTFOLIO,
      )

      // Total: 11033.85
      const total = sumKnown(result.map((s) => s.value))
      expect(total).toBeCloseTo(11033.85, 2)

      // Percentages should sum to 100
      const percentSum = sumKnown(result.map((s) => s.percentage))
      expect(percentSum).toBeCloseTo(100, 1)

      // Cash: 5741 / 11033.85 = 52.03%
      const cash = result.find((s) => s.key === "Cash")
      expect(cash?.percentage).toBeCloseTo(52.03, 1)
    })
  })

  describe("grouping by asset", () => {
    it("should aggregate positions by individual asset", () => {
      const result = transformToAllocationSlices(
        holdingContract,
        "asset",
        ValueIn.PORTFOLIO,
      )

      // Should have 5 assets (including zero-value SMH)
      expect(result.length).toBe(5)

      const assets = result.map((s) => s.key)
      expect(assets).toContain("BKNG")
      expect(assets).toContain("MCD")
      expect(assets).toContain("QQQ")
      expect(assets).toContain("SMH")
      expect(assets).toContain("USD")
    })

    it("should use asset name as label", () => {
      const result = transformToAllocationSlices(
        holdingContract,
        "asset",
        ValueIn.PORTFOLIO,
      )

      const bkng = result.find((s) => s.key === "BKNG")
      expect(bkng?.label).toBe("Booking Holdings Inc")

      const mcd = result.find((s) => s.key === "MCD")
      expect(mcd?.label).toBe("McDonald`s Corp")
    })

    it("should preserve individual market values", () => {
      const result = transformToAllocationSlices(
        holdingContract,
        "asset",
        ValueIn.PORTFOLIO,
      )

      const bkng = result.find((s) => s.key === "BKNG")
      expect(bkng?.value).toBeCloseTo(3780.03, 2)

      const smh = result.find((s) => s.key === "SMH")
      expect(smh?.value).toBe(0)
    })
  })

  describe("grouping by market", () => {
    it("should aggregate positions by market code", () => {
      const result = transformToAllocationSlices(
        holdingContract,
        "market",
        ValueIn.PORTFOLIO,
      )

      // Should have 2 markets: US and CASH
      expect(result.length).toBe(2)

      const markets = result.map((s) => s.key)
      expect(markets).toContain("US")
      expect(markets).toContain("CASH")
    })

    it("groups a private bank account under CASH, as the holdings table does", () => {
      const positions: HoldingContract["positions"] = JSON.parse(
        JSON.stringify(holdingContract.positions),
      )
      const [firstKey] = Object.keys(positions)
      const account = positions[firstKey]
      account.asset = {
        ...account.asset,
        cashLike: true,
        market: { ...account.asset.market, code: "PRIVATE" },
        assetCategory: { id: "ACCOUNT", name: "Bank Account" },
      }
      const result = transformToAllocationSlices(
        { ...holdingContract, positions },
        "market",
        ValueIn.PORTFOLIO,
      )

      expect(result.map((s) => s.key)).not.toContain("PRIVATE")
      expect(result.map((s) => s.key)).toContain("CASH")
    })

    it("should sum market values per market", () => {
      const result = transformToAllocationSlices(
        holdingContract,
        "market",
        ValueIn.PORTFOLIO,
      )

      // US market: BKNG + MCD + QQQ + SMH = 5292.85
      const us = result.find((s) => s.key === "US")
      expect(us?.value).toBeCloseTo(5292.85, 2)

      // CASH market: USD = 5741.0
      const cash = result.find((s) => s.key === "CASH")
      expect(cash?.value).toBeCloseTo(5741.0, 2)
    })
  })

  describe("edge cases", () => {
    it("should handle holdings with no positions", () => {
      const emptyHoldings: HoldingContract = {
        ...holdingContract,
        positions: {},
      }

      const result = transformToAllocationSlices(
        emptyHoldings,
        "category",
        ValueIn.PORTFOLIO,
      )

      expect(result).toEqual([])
    })

    it("should use different valueIn currencies", () => {
      const portfolioResult = transformToAllocationSlices(
        holdingContract,
        "category",
        ValueIn.PORTFOLIO,
      )
      const baseResult = transformToAllocationSlices(
        holdingContract,
        "category",
        ValueIn.BASE,
      )

      // In this test data, PORTFOLIO and BASE are both USD so values should be the same
      expect(portfolioResult[0].value).toBe(baseResult[0].value)
    })
  })

  describe("colors", () => {
    it("should assign colors to slices", () => {
      const result = transformToAllocationSlices(
        holdingContract,
        "category",
        ValueIn.PORTFOLIO,
      )

      result.forEach((slice) => {
        expect(slice.color).toBeDefined()
        expect(slice.color).toMatch(/^#[0-9A-Fa-f]{6}$/)
      })
    })

    it("should use consistent colors for known categories", () => {
      const result = transformToAllocationSlices(
        holdingContract,
        "category",
        ValueIn.PORTFOLIO,
      )

      const equity = result.find((s) => s.key === "Equity")
      expect(equity?.color).toBe("#3B82F6") // blue

      const etf = result.find((s) => s.key === "ETF")
      expect(etf?.color).toBe("#10B981") // green

      const cash = result.find((s) => s.key === "Cash")
      expect(cash?.color).toBe("#6B7280") // gray
    })
  })

  describe("transformFxAllocationSlices", () => {
    it("matches BASE valueIn slices at unit FX rate", () => {
      const fx = transformFxAllocationSlices(holdingContract, "category", {
        USD: 1,
      })
      const base = transformToAllocationSlices(
        holdingContract,
        "category",
        ValueIn.BASE,
      )

      expect(fx.map((s) => s.key)).toEqual(base.map((s) => s.key))
      fx.forEach((slice, i) => {
        expect(slice.value).toBeCloseTo(base[i].value ?? NaN, 2)
      })
    })

    it("applies per-currency FX rate to market values", () => {
      const fx = transformFxAllocationSlices(holdingContract, "category", {
        USD: 2,
      })

      // All positions are USD in the fixture → every value doubles.
      const cash = fx.find((s) => s.key === "Cash")
      expect(cash?.value).toBeCloseTo(5741.0 * 2, 2)

      // Percentages are rate-invariant.
      const percentSum = sumKnown(fx.map((s) => s.percentage))
      expect(percentSum).toBeCloseTo(100, 1)
    })

    it("a position whose currency has no rate is left out and named, and shares are of the rest", () => {
      // Re-denominate one holding in NZD; only USD has a rate.
      const contract: HoldingContract = JSON.parse(
        JSON.stringify(holdingContract),
      )
      const base = contract.positions["BKNG:US"].moneyValues.BASE
      base.currency = { code: "NZD", name: "NZ Dollar", symbol: "$" }

      const fx = transformFxAllocationSlices(contract, "asset", { USD: 1 })

      // What is not known comes last.
      const last = fx[fx.length - 1]
      expect(last.key).toBe("BKNG")
      expect(last.value).toBeNull()
      expect(last.gainOnDay).toBeNull()
      expect(last.percentage).toBeNull()
      expect(last.leftOut).toEqual([
        expect.objectContaining({ code: "BKNG", reason: "NO_RATE" }),
      ])
      expect(knownTotal(fx.map((s) => s.percentage))).toBeCloseTo(100, 5)
      expect(fx.find((s) => s.key === "USD")?.value).toBeCloseTo(5741.0, 2)
    })

    it("a group shows its known part, and names a position without a value", () => {
      const contract: HoldingContract = JSON.parse(
        JSON.stringify(holdingContract),
      )
      const { BASE, TRADE } = contract.positions["BKNG:US"].moneyValues
      const others = 4851.83 - (BASE.marketValue ?? NaN)
      BASE.marketValue = null
      TRADE.marketValue = null

      const fx = transformFxAllocationSlices(contract, "category", { USD: 1 })
      const base = transformToAllocationSlices(
        contract,
        "category",
        ValueIn.BASE,
      )

      for (const slices of [fx, base]) {
        const equity = slices.find((s) => s.key === "Equity")
        expect(equity?.value).toBeCloseTo(others, 2)
        expect(equity?.leftOut).toEqual([
          expect.objectContaining({ code: "BKNG", reason: "NO_PRICE" }),
        ])
        expect(knownTotal(slices.map((s) => s.percentage))).toBeCloseTo(100, 5)
      }
    })

    it("suppresses zero-value holdings", () => {
      const fx = transformFxAllocationSlices(holdingContract, "asset", {
        USD: 1,
      })

      // SMH is held at 0 value in the fixture — it must not appear.
      expect(fx.map((s) => s.key)).not.toContain("SMH")
      fx.forEach((slice) => expect(slice.value).not.toBe(0))
    })

    it("keeps the values, without shares, when they add up to zero or less", () => {
      const contract: HoldingContract = JSON.parse(
        JSON.stringify(holdingContract),
      )
      // Equity 4,851.83 and ETF 441.02 against cash owed.
      const cash = Object.values(contract.positions).find(
        (p) => p.asset.code === "USD",
      )
      if (!cash) throw new Error("the fixture holds no cash")
      for (const owed of [-5292.85, -6000]) {
        cash.moneyValues.BASE.marketValue = owed
        const slices = transformFxAllocationSlices(contract, "category", {
          USD: 1,
        })
        expect(slices.map((s) => s.key)).toEqual(["Equity", "ETF", "Cash"])
        expect(slices[2].value).toBe(owed)
        expect(slices.map((s) => s.percentage)).toEqual([null, null, null])
      }
    })

    it("returns [] for holdings with no positions", () => {
      const empty: HoldingContract = { ...holdingContract, positions: {} }
      expect(
        transformFxAllocationSlices(empty, "category", { USD: 1 }),
      ).toEqual([])
    })
  })

  describe("sorting", () => {
    it("should sort slices by value descending", () => {
      const result = transformToAllocationSlices(
        holdingContract,
        "category",
        ValueIn.PORTFOLIO,
      )

      // Cash (5741) > Equity (4851.83) > ETF (441.02)
      expect(result[0].key).toBe("Cash")
      expect(result[1].key).toBe("Equity")
      expect(result[2].key).toBe("ETF")
    })
  })
})

describe("the IRR of a slice", () => {
  const holdingContract = testHoldings.data as unknown as HoldingContract
  const irrOf = (
    contract: HoldingContract,
    groupBy: "category" | "asset",
    key: string,
  ): number | null | undefined =>
    transformToAllocationSlices(contract, groupBy, ValueIn.PORTFOLIO).find(
      (s) => s.key === key,
    )?.irr

  it("is the group's return as svc-position worked it out", () => {
    const contract = {
      ...holdingContract,
      groupReturns: { ASSET_CLASS: { Equity: { PORTFOLIO: 0.21 } } },
    } as unknown as HoldingContract

    expect(irrOf(contract, "category", "Equity")).toBe(0.21)
    expect(irrOf(contract, "category", "ETF")).toBeNull()
  })

  it("is none when an older svc-position sends no group returns", () => {
    expect(irrOf(holdingContract, "category", "Equity")).toBeNull()
  })

  it("is the holding's own when the slice is one holding", () => {
    const own = Object.values(holdingContract.positions).find(
      (p) => p.asset.code === "BKNG",
    )?.moneyValues.PORTFOLIO.irr

    expect(own).toBeDefined()
    expect(irrOf(holdingContract, "asset", "BKNG")).toBe(own)
  })
})
