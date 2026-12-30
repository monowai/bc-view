import type {
  RetirementPlan,
  UserIndependenceSettings,
} from "types/independence"
import { seedFromPlan } from "../seedFromPlan"
import { DEFAULT_SCENARIO_STATE } from "../types"

const plan: RetirementPlan = {
  id: "p1",
  ownerId: "u1",
  name: "Test plan",
  planningHorizonYears: 30,
  lifeExpectancy: 90,
  monthlyExpenses: 5000,
  expensesCurrency: "SGD",
  cashReturnRate: 0.03,
  equityReturnRate: 0.07,
  housingReturnRate: 0.04,
  inflationRate: 0.025,
  cashAllocation: 0.3,
  equityAllocation: 0.7,
  housingAllocation: 0,
  pensionMonthly: 800,
  socialSecurityMonthly: 200,
  otherIncomeMonthly: 100,
  workingIncomeMonthly: 0,
  workingExpensesMonthly: 0,
  taxesMonthly: 0,
  bonusMonthly: 0,
  investmentAllocationPercent: 0.8,
  isPrimary: true,
  createdDate: "2026-01-01",
  updatedDate: "2026-01-01",
}

const settings: UserIndependenceSettings = {
  id: "s1",
  ownerId: "u1",
  yearOfBirth: 1980,
  targetIndependenceAge: 60,
  lifeExpectancy: 92,
  createdDate: "2026-01-01",
  updatedDate: "2026-01-01",
}

const IN_2026 = new Date(2026, 5, 15)

describe("seedFromPlan", () => {
  it("returns DEFAULT_SCENARIO_STATE when plan is undefined", () => {
    expect(seedFromPlan(undefined, settings)).toEqual(DEFAULT_SCENARIO_STATE)
  })

  it("is a year younger before the birthday month, as svc-retire counts", () => {
    const bornInOctober = { ...settings, monthOfBirth: 10 }
    const ageIn = (month: number): number | null =>
      seedFromPlan(plan, bornInOctober, new Date(2026, month - 1, 1)).currentAge
    expect(ageIn(9)).toBe(45)
    expect(ageIn(10)).toBe(46)
  })

  it("seeds ages from settings and today", () => {
    const seed = seedFromPlan(plan, settings, IN_2026)
    expect(seed.currentAge).toBe(46) // 2026 - 1980
    expect(seed.retirementAge).toBe(60)
    expect(seed.lifeExpectancy).toBe(92)
  })

  it("does not guess a retirement age the owner has not set", () => {
    const seed = seedFromPlan(
      plan,
      { ...settings, targetIndependenceAge: undefined },
      IN_2026,
    )
    expect(seed.retirementAge).toBeNull()
  })

  it("seeds retirementAge from the age at retiredOn when retired", () => {
    const retired: UserIndependenceSettings = {
      ...settings,
      yearOfBirth: 1960,
      monthOfBirth: 6,
      targetIndependenceAge: 70,
      retiredOn: "2024-03-01",
    }
    const seed = seedFromPlan(plan, retired, IN_2026)
    expect(seed.currentAge).toBe(66)
    expect(seed.retirementAge).toBe(63)
  })

  it("falls back to plan.lifeExpectancy when settings lacks one", () => {
    const partial: UserIndependenceSettings = {
      ...settings,
      lifeExpectancy: 0,
    }
    // settings.lifeExpectancy is 0 (falsy) — should fall back
    const seed = seedFromPlan(plan, {
      ...partial,
      lifeExpectancy: undefined as unknown as number,
    })
    expect(seed.lifeExpectancy).toBe(90)
  })

  it("does not know currentAge when yearOfBirth is missing", () => {
    const seed = seedFromPlan(plan, { ...settings, yearOfBirth: undefined })
    expect(seed.currentAge).toBeNull()
  })

  it("seeds pension, social security and other income as separate fields", () => {
    const seed = seedFromPlan(plan, settings, IN_2026)
    expect(seed.pensionMonthly).toBe(800)
    expect(seed.socialSecurityMonthly).toBe(200)
    expect(seed.otherIncomeMonthly).toBe(100)
  })

  it("leaves liquidAssets and realReturn null to signal 'derive from plan'", () => {
    const seed = seedFromPlan(plan, settings, IN_2026)
    expect(seed.liquidAssets).toBeNull()
    expect(seed.realReturn).toBeNull()
  })

  it("seeds monthlyExpenses + inflation from plan", () => {
    const seed = seedFromPlan(plan, settings, IN_2026)
    expect(seed.monthlyExpenses).toBe(5000)
    expect(seed.inflation).toBe(0.025)
  })
})
