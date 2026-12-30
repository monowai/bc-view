import type { PrivateAssetConfig } from "types/beancounter"
import type { IndependencePlan, RetirementPlan } from "types/independence"
import { planRetirementAge, type RetirementDemographics } from "./age"

/**
 * What a plan takes a policy's premiums to do: they rise with inflation and
 * stop at retirement. Left out where there is no plan or profile to say;
 * svc-retire then falls back to 2.5% and premiums until the payout.
 */
export interface PolicyAssumptions {
  /** Decimal fraction. */
  inflationRate?: number
  retirementAge?: number
}

/** A plan that inherits its rates runs on its journey's, where that states one. */
export function policyAssumptions(
  plan:
    Pick<RetirementPlan, "inflationRate" | "assumptionsInherited"> | undefined,
  journey: Pick<IndependencePlan, "inflationRate"> | undefined,
  settings: RetirementDemographics | undefined,
): PolicyAssumptions {
  const inherited =
    plan && plan.assumptionsInherited !== false
      ? journey?.inflationRate
      : undefined
  return {
    inflationRate: inherited ?? plan?.inflationRate,
    retirementAge: planRetirementAge(settings),
  }
}

/** The premium for a month; a yearly one is stored as entered, for the year. */
export function monthlyPremium(
  amount: number | undefined,
  frequency: PrivateAssetConfig["contributionFrequency"],
): number {
  return (amount ?? 0) / (frequency === "ANNUAL" ? 12 : 1)
}
