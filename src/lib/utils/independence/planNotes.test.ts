import { planNotes, planWarnings } from "./planNotes"

const PENSIONS =
  "Your pension settings could not be loaded, so this plan leaves them out."
const GENERAL =
  "Some of what this plan needs could not be loaded, so its figures may be wrong. Try again later."

describe("what a plan says of its own figures", () => {
  it("is nothing when all was loaded", () => {
    expect(planNotes({})).toEqual([])
    expect(planWarnings({ warnings: [], leftOut: [] })).toEqual([])
  })

  it("says that the pension settings are left out", () => {
    const projection = { warnings: ["PENSION_CONFIGS_UNAVAILABLE"] }
    expect(planWarnings(projection)).toEqual([PENSIONS])
    expect(planNotes(projection)).toEqual([PENSIONS])
  })

  it("warns once, in plain words, of whatever it does not know the code of", () => {
    const projection = { warnings: ["A_LATER_CODE", "ANOTHER_ONE"] }
    expect(planWarnings(projection)).toEqual([GENERAL])
    expect(planNotes(projection)).toEqual([GENERAL])
  })

  it("leaves what does not make a figure wrong to the report", () => {
    const projection = {
      warnings: ["NO_EXPENSES", "SPEND_BUDGET_UNAVAILABLE"],
    }
    expect(planWarnings(projection)).toEqual([])
    expect(planNotes(projection)).toHaveLength(2)
  })

  it("names a planned sale that does not happen, in the report too", () => {
    const projection = {
      unreachedSales: [
        {
          planId: "p1",
          assetId: "a1",
          disposalAge: 97,
          description: "Family home",
        },
        { planId: "p1", assetId: "a2", disposalAge: 70, description: null },
      ],
    }
    const sales = [
      "The planned sale of Family home at age 97 does not happen: it is outside the years of the plan, or the home is already sold by then.",
      "The planned sale of a property at age 70 does not happen: it is outside the years of the plan, or the home is already sold by then.",
    ]
    expect(planNotes(projection)).toEqual(sales)
    expect(planWarnings(projection)).toEqual([])
  })
})
