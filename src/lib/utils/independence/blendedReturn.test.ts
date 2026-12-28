import type { Position } from "types/beancounter"
import { blendedReturn } from "@lib/independence/blendedReturn"
import { makeAsset, makePosition } from "@test-fixtures/beancounter"

const holding = (
  marketValue: number | null,
  expectedReturnRate: number | undefined,
  effectiveReportCategory = "Equity",
): Position =>
  makePosition({
    asset: makeAsset({ expectedReturnRate, effectiveReportCategory }),
    moneyValues: { marketValue },
  })

describe("the return expected of what is held", () => {
  it("weighs each holding's own by its value", () => {
    expect(blendedReturn([holding(300, 0.08), holding(100, 0.04)])).toBeCloseTo(
      0.07,
    )
  })

  it("leaves out a holding without a value, and property", () => {
    expect(
      blendedReturn([
        holding(300, 0.08),
        holding(null, 0.5),
        holding(900, 0.01, "Property"),
      ]),
    ).toBeCloseTo(0.08)
  })

  it("is not known when no holding has a value, and the default when none is held", () => {
    expect(blendedReturn([holding(null, 0.08)])).toBeNull()
    expect(blendedReturn([])).toBe(0.03)
  })
})
