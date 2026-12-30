import type { LeftOut, MoneyValues, Position } from "types/beancounter"
import { ValueIn } from "@components/features/holdings/GroupByOptions"
import {
  completeValue,
  dayChangeOf,
  gainLeftOut,
  hasKnownGain,
  knownPart,
  knownTotal,
  leftOutOf,
  mergeLeftOut,
  valueLeftOut,
} from "@lib/leftOut"
import {
  makeAsset,
  makeCashAsset,
  makePosition,
} from "@test-fixtures/beancounter"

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
  debt: false,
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
    expect(part.sumOfHeld(costOf)).toBe(80)
  })

  it("is complete when everything has a value", () => {
    const part = partOf(position("BETA", { marketValue: 100 }))
    expect(part.value).toBe(100)
    expect(part.leftOut).toEqual([])
  })

  it("is worth nothing when nothing is held", () => {
    expect(partOf().value).toBe(0)
  })

  it("has no value when all that is still held is left out, nor has what was sold a figure", () => {
    const part = partOf(
      position("SOLD", { marketValue: 0, realisedGain: 30, total: 0 }),
      position("ACME", { marketValue: null }),
    )
    expect(part.value).toBeNull()
    expect(
      part.sumOfHeld((p) => p.moneyValues.PORTFOLIO.realisedGain),
    ).toBeNull()
  })

  it("has no figure at all when nothing counts", () => {
    expect(
      partOf(position("ACME", { marketValue: null, costValue: 50 })).sumOfHeld(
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
    expect(part.sumOfHeld(costOf)).toBeNull()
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
  it("one that is a debt in any of the lists is a debt", () => {
    const debt = { ...acme, debt: true }
    expect(mergeLeftOut([[debt], null, [acme]])).toEqual([debt])
  })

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

describe("what a value and a gain leave out", () => {
  const pension: LeftOut = {
    assetId: "PENSION",
    code: "PENSION",
    name: "Pension",
    reason: "NO_COST",
    debt: false,
  }
  const later = { ...acme, reason: "LATER" } as unknown as LeftOut

  it("a holding with no cost is in the value, and not in the gain", () => {
    expect(valueLeftOut([acme, pension])).toEqual([acme])
    expect(gainLeftOut([acme, pension])).toEqual([acme, pension])
  })

  it("a gain that leaves out no more than the value needs no note of its own", () => {
    expect(gainLeftOut([acme])).toEqual([])
    expect(gainLeftOut(undefined)).toEqual([])
  })

  it("a reason of a later version leaves the holding out of the value", () => {
    expect(valueLeftOut([later])).toEqual([later])
  })

  it("only a value that leaves nothing out can size a trade", () => {
    expect(completeValue({ marketValue: 100, leftOut: [acme] })).toBeNull()
    expect(completeValue({ marketValue: 100, leftOut: [later] })).toBeNull()
    expect(completeValue({ marketValue: 100, leftOut: [pension] })).toBe(100)
    expect(completeValue({ marketValue: 100 })).toBe(100)
  })
})

describe("whether a gain is known", () => {
  const knows = (money: Partial<MoneyValues>, isCash = false): boolean => {
    const holding = position("NZD", money)
    if (isCash) holding.asset = makeCashAsset()
    return hasKnownGain(holding, ValueIn.PORTFOLIO)
  }

  it("of a cash account it is without what was paid in, which nothing shows", () => {
    expect(knows({ totalGain: 5, purchases: null }, true)).toBe(true)
    expect(knows({ totalGain: null, purchases: 5 }, true)).toBe(false)
  })

  it("of any other holding it takes what was paid in", () => {
    expect(knows({ totalGain: 5, purchases: null })).toBe(false)
    expect(knows({ totalGain: 5, purchases: 5 })).toBe(true)
  })
})

describe("a debt that is left out", () => {
  const overdrawn = makePosition({
    asset: makeAsset({ id: "NZD", code: "NZD", name: "NZD account" }),
    moneyValues: { marketValue: -500 },
    buckets: Object.values(ValueIn),
  })
  const inTrade = overdrawn.moneyValues.TRADE
  const withoutRate: Position = {
    ...overdrawn,
    moneyValues: {
      ...overdrawn.moneyValues,
      PORTFOLIO: { ...inTrade, marketValue: null, gainOnDay: null },
    },
  }
  const beta = position("BETA", { marketValue: 100, gainOnDay: 5 })

  it("is one when its value in its own currency is below zero", () => {
    expect(leftOutOf(withoutRate)).toMatchObject({
      reason: "NO_RATE",
      debt: true,
    })
    expect(leftOutOf(beta).debt).toBe(false)
  })

  it("is one by its units when it has no value there either", () => {
    const unpriced = { marketValue: null }
    expect(
      leftOutOf(position("ACME", { ...unpriced, total: -3 })),
    ).toMatchObject({ reason: "NO_PRICE", debt: true })
    expect(leftOutOf(position("ACME", { ...unpriced, total: 3 })).debt).toBe(
      false,
    )
  })

  it("leaves no total, and the gain of the others", () => {
    const part = partOf(beta, withoutRate)
    expect(part.value).toBeNull()
    expect(part.sumOfHeld((p) => p.moneyValues.PORTFOLIO.gainOnDay)).toBe(5)
    expect(dayChangeOf([beta, withoutRate], ValueIn.PORTFOLIO)).toMatchObject({
      gainOnDay: 5,
      changePercent: null,
      gainOnDayLeftOut: [{ code: "NZD" }],
    })
  })

  it("leaves no total of parts either, unless only its cost is not known", () => {
    const debt = leftOutOf(withoutRate)
    expect(knownTotal([100, null], [debt])).toBeNull()
    expect(knownTotal([100, null], [acme])).toBe(100)
    expect(knownTotal([100, -500], [{ ...debt, reason: "NO_COST" }])).toBe(-400)
  })

  it("is named beside a gain as left out of it, for the gain is shown", () => {
    const [named] = gainLeftOut([leftOutOf(withoutRate)])
    expect(named).toMatchObject({ code: "NZD", debt: false })
  })
})
