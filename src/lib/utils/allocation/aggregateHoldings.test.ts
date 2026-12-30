import type { GroupTotal, HoldingContract, LeftOut } from "types/beancounter"
import { GroupBy, ValueIn } from "@components/features/holdings/GroupByOptions"
import {
  AllocationSlice,
  transformToAllocationSlices,
} from "./aggregateHoldings"
import { sumKnown } from "@lib/known"
import { makeContract, makeGroupTotal } from "@test-fixtures/beancounter"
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

  it("groups by market as svc-position has it", () => {
    const contract = makeContract([], {
      groupBy: GroupBy.MARKET,
      groups: {
        US: makeGroupTotal({ marketValue: 60 }),
        CASH: makeGroupTotal({ marketValue: 40 }),
      },
    })
    expect(
      transformToAllocationSlices(contract, "market", ValueIn.PORTFOLIO),
    ).toMatchObject([
      { key: "US", value: 60, percentage: 60 },
      { key: "CASH", value: 40, percentage: 40 },
    ])
  })

  describe("edge cases", () => {
    it("should handle holdings with no positions", () => {
      const emptyHoldings: HoldingContract = {
        ...holdingContract,
        positions: {},
        groupTotals: {},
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

  describe("what is not known, owed or empty", () => {
    const slicesOf = (groups: Record<string, GroupTotal>): AllocationSlice[] =>
      transformToAllocationSlices(
        makeContract([], { groups }),
        "category",
        ValueIn.BASE,
      )

    it("a group shows its known part, and names a position without a value", () => {
      const unpriced: LeftOut = {
        assetId: "BKNG",
        code: "BKNG",
        name: "BKNG",
        reason: "NO_PRICE",
      }
      const [equity, etf] = slicesOf({
        Equity: makeGroupTotal({ marketValue: 75, leftOut: [unpriced] }),
        ETF: makeGroupTotal({ marketValue: 25 }),
      })
      expect(equity).toMatchObject({
        value: 75,
        percentage: 75,
        leftOut: [unpriced],
      })
      expect(etf).toMatchObject({ percentage: 25, leftOut: [] })
    })

    it.each([-100, -200])(
      "keeps the values, without shares, beside %d owed",
      (owed) => {
        const slices = slicesOf({
          Equity: makeGroupTotal({ marketValue: 100 }),
          Cash: makeGroupTotal({ marketValue: owed }),
        })
        expect(slices).toMatchObject([
          { key: "Equity", value: 100, percentage: null },
          { key: "Cash", value: owed, percentage: null },
        ])
      },
    )

    it("returns [] for holdings with no positions", () => {
      const empty: HoldingContract = makeContract([])
      expect(
        transformToAllocationSlices(empty, "category", ValueIn.BASE),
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
    const contract = makeContract([], {
      groups: {
        Equity: makeGroupTotal({ marketValue: 1, irr: 0.21 }),
        ETF: makeGroupTotal({ marketValue: 1 }),
      },
    })

    expect(irrOf(contract, "category", "Equity")).toBe(0.21)
    expect(irrOf(contract, "category", "ETF")).toBeNull()
  })

  it("is the holding's own when the slice is one holding", () => {
    const own = Object.values(holdingContract.positions).find(
      (p) => p.asset.code === "BKNG",
    )?.moneyValues.PORTFOLIO.irr

    expect(own).toBeDefined()
    expect(irrOf(holdingContract, "asset", "BKNG")).toBe(own)
  })
})
