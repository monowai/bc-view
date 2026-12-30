import type {
  RetirementPlan,
  UserIndependenceSettings,
} from "types/independence"
import {
  currentAgeFromSettings,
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
  now: Date = new Date(),
): ScenarioState {
  if (!plan) {
    return { ...DEFAULT_SCENARIO_STATE }
  }

  return {
    currentAge: currentAgeFromSettings(settings, now) ?? null,
    retirementAge: planRetirementAge(settings) ?? null,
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
