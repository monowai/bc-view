import {
  makeIndependenceSettings,
  makeJourney,
  makePlan,
} from "@test-fixtures/independence"
import { monthlyPremium, policyAssumptions } from "./policyAssumptions"

const settings = { yearOfBirth: 1980, targetIndependenceAge: 60 }

describe("policyAssumptions", () => {
  it("takes the plan's own inflation and the owner's retirement age", () => {
    expect(
      policyAssumptions(makePlan({ inflationRate: 0.03 }), undefined, settings),
    ).toEqual({ inflationRate: 0.03, retirementAge: 60 })
  })

  it("takes the journey's inflation while the plan inherits it", () => {
    const journey = makeJourney({ inflationRate: 0.04 })
    const plan = makePlan({ inflationRate: 0.03, assumptionsInherited: true })
    expect(policyAssumptions(plan, journey, settings).inflationRate).toBe(0.04)
    expect(
      policyAssumptions(
        { ...plan, assumptionsInherited: false },
        journey,
        settings,
      ).inflationRate,
    ).toBe(0.03)
  })

  it("states neither without a plan and a profile", () => {
    expect(policyAssumptions(undefined, undefined, undefined)).toEqual({
      inflationRate: undefined,
      retirementAge: undefined,
    })
  })
})

describe("monthlyPremium", () => {
  it("spreads a yearly premium over its months", () => {
    expect(monthlyPremium(1200, "ANNUAL")).toBe(100)
    expect(monthlyPremium(1200, "MONTHLY")).toBe(1200)
    expect(monthlyPremium(undefined, undefined)).toBe(0)
  })
})
