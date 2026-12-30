import {
  propertyNotes,
  propertySaleLabel,
  propertySaleSentence,
  propertySales,
  withPropertyNotes,
} from "@lib/independence/propertySales"
import type { PropertySale } from "types/independence"

const planned: PropertySale = { reason: "PLANNED", amount: 250_000 }
const forced: PropertySale = { reason: "OUT_OF_MONEY", amount: 400_000 }

const row = (
  age: number,
  sales?: PropertySale[],
  extra: { housingValue?: number; propertyLiquidated?: boolean } = {},
): {
  age: number
  propertySales?: PropertySale[]
  housingValue?: number
  propertyLiquidated?: boolean
} => ({ age, propertySales: sales, ...extra })

describe("propertySales", () => {
  it("lists the backend's sales with their ages, the working years first", () => {
    expect(
      propertySales({
        accumulationProjections: [row(58, [planned]), row(59, [])],
        yearlyProjections: [row(60, []), row(69, [planned, forced])],
      }),
    ).toEqual([
      { age: 58, reason: "PLANNED" },
      { age: 69, reason: "PLANNED" },
      { age: 69, reason: "OUT_OF_MONEY" },
    ])
  })

  it("names one reason once a year, however many homes were sold", () => {
    expect(
      propertySales({ yearlyProjections: [row(70, [planned, planned])] }),
    ).toEqual([{ age: 70, reason: "PLANNED" }])
  })

  it("does not take a fall in the property's value for a sale", () => {
    expect(
      propertySales({
        yearlyProjections: [
          row(69, [], { housingValue: 500_000 }),
          row(70, [], { housingValue: 0 }),
        ],
      }),
    ).toEqual([])
  })

  it("reads the first flagged year from a backend that sends no sales", () => {
    expect(
      propertySales({
        yearlyProjections: [
          row(68),
          row(69, undefined, { propertyLiquidated: true }),
          row(70, undefined, { propertyLiquidated: true }),
        ],
      }),
    ).toEqual([{ age: 69, reason: "OUT_OF_MONEY" }])
  })

  it("reads the plan's own sale age when such a backend flags no year", () => {
    expect(
      propertySales({ yearlyProjections: [row(68)], liquidationAge: 69 }),
    ).toEqual([{ age: 69, reason: "OUT_OF_MONEY" }])
  })
})

describe("propertySaleSentence", () => {
  it("says why the home is sold", () => {
    expect(propertySaleSentence({ age: 69, reason: "OUT_OF_MONEY" })).toBe(
      "Your home is sold at 69 to cover spending.",
    )
    expect(propertySaleSentence({ age: 70, reason: "PLANNED" })).toBe(
      "Your home is sold at 70, as planned.",
    )
  })
})

describe("propertySaleLabel", () => {
  it("is short enough for a chart", () => {
    expect(propertySaleLabel({ age: 69, reason: "OUT_OF_MONEY" })).toBe(
      "Home sold at 69",
    )
    expect(propertySaleLabel({ age: 70, reason: "PLANNED" })).toBe(
      "Home sold at 70, as planned",
    )
  })
})

describe("withPropertyNotes", () => {
  it("follows the sentence with what becomes of the home, if anything", () => {
    const sold = { yearlyProjections: [row(69, [forced])] }
    expect(withPropertyNotes("Money lasts.", sold, false)).toBe(
      "Money lasts. Your home is sold at 69 to cover spending.",
    )
    expect(withPropertyNotes("Money lasts.", {}, false)).toBe("Money lasts.")
  })
})

describe("propertyNotes", () => {
  const owned = { housingValue: 500_000 }

  it("gives a sentence to each sale", () => {
    expect(
      propertyNotes(
        { yearlyProjections: [row(69, [forced]), row(72, [planned])] },
        false,
      ),
    ).toEqual([
      "Your home is sold at 69 to cover spending.",
      "Your home is sold at 72, as planned.",
    ])
  })

  it("says the home is kept when money runs out and it is never sold", () => {
    const projection = {
      yearlyProjections: [row(73, [], owned), row(74, [], owned)],
      depletionAge: 74,
    }
    expect(propertyNotes(projection, true)).toEqual(["Your home is kept."])
    expect(propertyNotes(projection, false)).toEqual([])
  })

  it("says the home is kept when money runs out before retirement", () => {
    const projection = {
      accumulationProjections: [row(58, [], owned)],
      yearlyProjections: [row(65, [], owned)],
      depletionAge: 58,
    }
    expect(propertyNotes(projection, true)).toEqual(["Your home is kept."])
  })

  it("says nothing of a home there is not, or when money lasts", () => {
    expect(
      propertyNotes(
        { yearlyProjections: [row(74, [])], depletionAge: 74 },
        true,
      ),
    ).toEqual([])
    expect(
      propertyNotes({ yearlyProjections: [row(74, [], owned)] }, true),
    ).toEqual([])
  })

  it("tells of a planned sale even when the home is never sold for want of money", () => {
    expect(
      propertyNotes(
        {
          yearlyProjections: [row(70, [planned], owned), row(80, [])],
          depletionAge: 80,
        },
        true,
      ),
    ).toEqual(["Your home is sold at 70, as planned."])
  })
})
