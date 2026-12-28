import type { LeftOut, MoneyValues, Position } from "types/beancounter"
import { ValueIn } from "@components/features/holdings/GroupByOptions"
import { knownPart, knownTotal, leftOutOf, mergeLeftOut } from "@lib/leftOut"
import { makeAsset, makePosition } from "@test-fixtures/beancounter"

const position = (
  code: string,
  { total = 1, ...money }: Partial<MoneyValues> & { total?: number } = {},
): Position => {
  const made = makePosition({
    asset: makeAsset({ id: code, code, name: `${code} Co` }),
    moneyValues: money,
    buckets: Object.values(ValueIn),
  })
  return { ...made, quantityValues: { ...made.quantityValues, total } }
}

const partOf = (...positions: Position[]): ReturnType<typeof knownPart> =>
  knownPart(positions, ValueIn.PORTFOLIO)

const costOf = (p: Position): number | null => p.moneyValues.PORTFOLIO.costValue

const acme: LeftOut = {
  assetId: "ACME",
  code: "ACME",
  name: "ACME Co",
  reason: "NO_PRICE",
}

describe("the known part of what is held", () => {
  it("counts what has a value and names what has none", () => {
    const part = partOf(
      position("BETA", { marketValue: 100, costValue: 80 }),
      position("ACME", { marketValue: null, costValue: 50 }),
    )
    expect(part.value).toBe(100)
    expect(part.leftOut).toEqual([acme])
    // A gain is that of what the value counts, so its cost is too.
    expect(part.sum(costOf)).toBe(80)
  })

  it("is complete when everything has a value", () => {
    const part = partOf(position("BETA", { marketValue: 100 }))
    expect(part.value).toBe(100)
    expect(part.leftOut).toEqual([])
  })

  it("is worth nothing when nothing is held", () => {
    expect(partOf().value).toBe(0)
  })

  it("has no value when all that is held is left out, and still the gain of what was sold", () => {
    const part = partOf(
      position("SOLD", { marketValue: 0, realisedGain: 30, total: 0 }),
      position("ACME", { marketValue: null }),
    )
    expect(part.value).toBeNull()
    expect(part.sum((p) => p.moneyValues.PORTFOLIO.realisedGain)).toBe(30)
  })

  it("has no figure at all when nothing counts", () => {
    expect(
      partOf(position("ACME", { marketValue: null, costValue: 50 })).sum(
        costOf,
      ),
    ).toBeNull()
  })

  it("does not know a sum that a counted holding has an unknown part in", () => {
    const part = partOf(
      position("BETA", { marketValue: 100, costValue: null }),
      position("GAMMA", { marketValue: 50, costValue: 40 }),
    )
    expect(part.value).toBe(150)
    expect(part.sum(costOf)).toBeNull()
  })
})

describe("why a holding is left out", () => {
  it("is its price when it has no value in its own currency", () => {
    expect(leftOutOf(position("ACME", { marketValue: null })).reason).toBe(
      "NO_PRICE",
    )
  })

  it("is the rate when it has one there", () => {
    expect(leftOutOf(position("ACME", { marketValue: 5 })).reason).toBe(
      "NO_RATE",
    )
  })
})

describe("putting parts together", () => {
  it("adds up those with a known part", () => {
    expect(knownTotal([100, null, -20])).toBe(80)
    expect(knownTotal([])).toBe(0)
  })

  it("is not known when none has one", () => {
    expect(knownTotal([null, null])).toBeNull()
  })

  it("names an asset once, and nothing for a list never sent", () => {
    expect(mergeLeftOut([[acme], undefined, [acme]])).toEqual([acme])
  })
})
