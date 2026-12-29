import type {
  RetirementPlan,
  UserIndependenceSettings,
} from "types/independence"
import {
  DEFAULT_RETIREMENT_AGE,
  planRetirementAge,
} from "@lib/independence/age"
import { DEFAULT_SCENARIO_STATE, type ScenarioState } from "./types"

/**
 * Seed a ScenarioState from the saved plan + user settings. Called on plan
 * load and on reset. `liquidAssets` and `realReturn` are left `null` so the
 * projection uses live holdings / plan per-asset rates until the user moves
 * those sliders explicitly.
 */
export function seedFromPlan(
  plan: RetirementPlan | undefined,
  settings: UserIndependenceSettings | undefined,
  currentYear: number = new Date().getFullYear(),
): ScenarioState {
  if (!plan) {
    return { ...DEFAULT_SCENARIO_STATE }
  }

  const yearOfBirth = settings?.yearOfBirth
  const currentAge =
    yearOfBirth != null ? Math.max(0, currentYear - yearOfBirth) : null

  return {
    currentAge,
    retirementAge: planRetirementAge(settings) ?? DEFAULT_RETIREMENT_AGE,
    lifeExpectancy: settings?.lifeExpectancy ?? plan.lifeExpectancy ?? null,
    liquidAssets: null,
    monthlyExpenses: plan.monthlyExpenses,
    pensionMonthly: plan.pensionMonthly ?? null,
    socialSecurityMonthly: plan.socialSecurityMonthly ?? null,
    otherIncomeMonthly: plan.otherIncomeMonthly ?? null,
    realReturn: null,
    inflation: plan.inflationRate,
    cashToInvestPercent: 0,
  }
}

/**
 * Whether the scenario differs from the seeded baseline. Used to surface a
 * "dirty" badge on the Reset / Save buttons and to decide whether to capture
 * a `baselineProjection` in the projection hook.
 */
export function isScenarioDirty(
  scenario: ScenarioState,
  plan: RetirementPlan | undefined,
  settings: UserIndependenceSettings | undefined,
  currentYear: number = new Date().getFullYear(),
): boolean {
  const seed = seedFromPlan(plan, settings, currentYear)
  return (
    scenario.currentAge !== seed.currentAge ||
    scenario.retirementAge !== seed.retirementAge ||
    scenario.lifeExpectancy !== seed.lifeExpectancy ||
    scenario.liquidAssets !== null ||
    scenario.monthlyExpenses !== seed.monthlyExpenses ||
    scenario.pensionMonthly !== seed.pensionMonthly ||
    scenario.socialSecurityMonthly !== seed.socialSecurityMonthly ||
    scenario.otherIncomeMonthly !== seed.otherIncomeMonthly ||
    scenario.realReturn !== null ||
    scenario.inflation !== seed.inflation ||
    scenario.cashToInvestPercent !== seed.cashToInvestPercent
  )
}
