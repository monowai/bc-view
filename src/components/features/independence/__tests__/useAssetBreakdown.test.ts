import { renderHook } from "@testing-library/react"
import type { HoldingContract, Position } from "types/beancounter"
import { useAssetBreakdown } from "../useAssetBreakdown"
import { makeAsset, makePosition } from "@test-fixtures/beancounter"

const holding = (code: string, name: string, value: number | null): Position =>
  makePosition({
    asset: makeAsset({ id: code, code, assetCategory: { id: name, name } }),
    moneyValues: { marketValue: value },
  })

const breakdownOf = (
  ...positions: Position[]
): ReturnType<typeof useAssetBreakdown> =>
  renderHook(() =>
    useAssetBreakdown({
      positions: Object.fromEntries(positions.map((p) => [p.asset.code, p])),
    } as unknown as HoldingContract),
  ).result.current

describe("what a plan can count on when a holding has no value", () => {
  it("is the rest", () => {
    expect(
      breakdownOf(
        holding("BETA", "Equity", 100),
        holding("ACME", "Equity", null),
        holding("HOME", "Property", 500),
      ),
    ).toMatchObject({
      liquidAssets: 100,
      nonSpendableAssets: 500,
      totalAssets: 600,
      hasAssets: true,
    })
  })

  it("is not known when nothing held has one, and something is held", () => {
    expect(breakdownOf(holding("ACME", "Equity", null))).toMatchObject({
      liquidAssets: null,
      nonSpendableAssets: 0,
      totalAssets: null,
      hasAssets: true,
    })
  })
})
