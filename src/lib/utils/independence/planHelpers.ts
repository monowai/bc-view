import { AllocationSlice } from "@lib/allocation/aggregateHoldings"
import {
  AssetDisposal,
  IndependencePlan,
  LifeEvent,
  ManualAssetCategory,
  RetirementPlan,
} from "types/independence"
import { GRAY, INDEPENDENCE, INVEST, WEALTH } from "@lib/chartPalette"
import { lessKnown, sumKnown } from "@lib/known"

/**
 * Echo a plan's full mutable state as a PlanRequest payload.
 *
 * svc-retire's PATCH /plans/{id} consumes a full PlanRequest: every
 * non-null field REPLACES the stored value and absent fields fall back to
 * request defaults (e.g. planningHorizonYears 25, expensesCurrency "USD",
 * feeRate 0) — a partial body silently clobbers plan settings. Any caller
 * updating a single field must spread this payload and override just the
 * fields it means to change.
 */
export function toPlanRequestPayload(
  plan: RetirementPlan,
): Record<string, unknown> {
  return {
    name: plan.name,
    planningHorizonYears: plan.planningHorizonYears,
    monthlyExpenses: plan.monthlyExpenses,
    expensesCurrency: plan.expensesCurrency,
    targetBalance: plan.targetBalance ?? null,
    cashReturnRate: plan.cashReturnRate,
    equityReturnRate: plan.equityReturnRate,
    housingReturnRate: plan.housingReturnRate,
    inflationRate: plan.inflationRate,
    feeRate: plan.feeRate ?? 0,
    investmentTaxRate: plan.investmentTaxRate ?? 0,
    // Deliberately NOT null-coalesced. `assumptionsInherited` is the one
    // field on this payload whose omission means "leave alone" rather than
    // "reset to the default", so a legacy row that never carried the flag
    // must go out without the key — defaulting it here would silently switch
    // such a stage onto (or off) its journey's rates on the next save.
    assumptionsInherited: plan.assumptionsInherited,
    cashAllocation: plan.cashAllocation,
    equityAllocation: plan.equityAllocation,
    housingAllocation: plan.housingAllocation,
    pensionMonthly: plan.pensionMonthly,
    socialSecurityMonthly: plan.socialSecurityMonthly,
    benefitsStartAge: plan.benefitsStartAge ?? null,
    otherIncomeMonthly: plan.otherIncomeMonthly,
    workingIncomeMonthly: plan.workingIncomeMonthly,
    workingExpensesMonthly: plan.workingExpensesMonthly,
    taxesMonthly: plan.taxesMonthly,
    bonusMonthly: plan.bonusMonthly,
    investmentAllocationPercent: plan.investmentAllocationPercent,
    lifeEvents: plan.lifeEvents ?? null,
    excludedPortfolioIds: parseExcludedPortfolioIds(plan.excludedPortfolioIds),
    excludedRentalAssetIds: parseExcludedRentalAssetIds(
      plan.excludedRentalAssetIds,
    ),
    country: plan.country ?? null,
    narrative: plan.narrative ?? null,
    primaryStrategy: plan.primaryStrategy ?? null,
    headlineMetric: plan.headlineMetric ?? null,
    // Echo the stage's stored wrapper-pool drawdown order (svc-retire #153
    // scope item 1) so a save that doesn't touch it doesn't silently reset
    // it to the engine default.
    withdrawalOrder: plan.withdrawalOrder ?? null,
  }
}

/**
 * The parent journey's target ending balance for a stage, if it has one
 * (svc-retire#282). Mirrors the backend's resolution rule —
 * `journey.targetBalance ?? stage.targetBalance` — for the half of it the
 * frontend needs: whether the journey's figure is the one that will win.
 * The stage's own value is deliberately not read here; showing it is the
 * caller's job (an "overridden by" hint beside the stage's own field), not
 * this helper's.
 *
 * A stored `0` reads as "no target stated" here, not as an override. `0` is
 * a legitimate PATCH value — the journey's own box explicitly says "Leave 0
 * for none" — but the backend's `??` resolution would still let it win over
 * a stage's own target, and "Overridden by the journey target (0)" reads as
 * an active override rather than the default it actually is. This helper
 * exists to drive that display-only hint, so it treats `0` the same as
 * absent for that purpose; it does not change what the backend resolves.
 *
 * Returns undefined when the stage isn't grouped into a journey, that
 * journey hasn't loaded yet, or the journey has never stated a target (or
 * has stated exactly `0`).
 */
export function journeyTargetBalance(
  plan: RetirementPlan,
  journeys: IndependencePlan[],
): number | undefined {
  if (!plan.independencePlanId) return undefined
  const journey = journeys.find((j) => j.id === plan.independencePlanId)
  return journey?.targetBalance || undefined
}

/**
 * Serialise the wizard's life-events array for the plan-update payload.
 *
 * Always emits a JSON string — even for an empty list — so svc-retire can
 * distinguish "user cleared all events" (`"[]"`) from "field not sent"
 * (`null`, which PATCH treats as "leave existing alone"). Without this,
 * deleting the last life event silently re-instated the old list on the
 * next refresh.
 */
export function serializeLifeEvents(events: LifeEvent[] | undefined): string {
  return JSON.stringify(events ?? [])
}

/**
 * Same contract as [serializeLifeEvents] but for the asset-disposal list.
 * Always emits a JSON string — `"[]"` for an empty list — so the backend
 * can distinguish "user cleared all disposals" from "field not sent".
 */
export function serializeAssetDisposals(
  disposals: AssetDisposal[] | undefined,
): string {
  return JSON.stringify(disposals ?? [])
}

export const HIDDEN_VALUE = "****"

// Manual asset category display configuration
const MANUAL_ASSET_CONFIG: Record<
  ManualAssetCategory,
  { label: string; color: string; isSpendable: boolean }
> = {
  CASH: { label: "Cash", color: GRAY[500], isSpendable: true },
  EQUITY: { label: "Equity", color: WEALTH[500], isSpendable: true },
  ETF: { label: "ETF", color: INVEST[500], isSpendable: true },
  MUTUAL_FUND: { label: "Mutual Fund", color: INVEST[700], isSpendable: true },
  RE: { label: "Property", color: INDEPENDENCE[500], isSpendable: false },
}

/**
 * Convert plan's manual asset values to AllocationSlice format.
 * Used when user has no portfolio holdings but has entered manual asset values.
 */
export function manualAssetsToSlices(
  manualAssets: Record<string, number> | undefined,
): AllocationSlice[] {
  if (!manualAssets) return []

  const slices: AllocationSlice[] = []
  const total = Object.values(manualAssets).reduce((sum, v) => sum + v, 0)

  for (const [category, value] of Object.entries(manualAssets)) {
    if (value <= 0) continue
    const config = MANUAL_ASSET_CONFIG[category as ManualAssetCategory]
    if (!config) continue

    slices.push({
      key: config.label,
      label: config.label,
      value,
      percentage: total > 0 ? (value / total) * 100 : 0,
      color: config.color,
      gainOnDay: 0,
      irr: 0,
      leftOut: [],
    })
  }

  return slices
}

/**
 * Parse excludedPortfolioIds from JSON string if needed.
 * Backend stores as JSON string, but frontend needs string[].
 */
export function parseExcludedPortfolioIds(
  value: string[] | string | undefined | null,
): string[] {
  if (!value) return []
  if (Array.isArray(value)) return value
  try {
    return JSON.parse(value)
  } catch {
    return []
  }
}

/**
 * Parse excludedRentalAssetIds from JSON string if needed.
 * Backend stores as JSON string, but frontend needs string[].
 */
export function parseExcludedRentalAssetIds(
  value: string[] | string | undefined | null,
): string[] {
  if (!value) return []
  if (Array.isArray(value)) return value
  try {
    return JSON.parse(value)
  } catch {
    return []
  }
}

/**
 * Parse manualAssets from JSON string if needed.
 * Backend stores as JSON string, but we need it as an object.
 */
export function parseManualAssets(
  manualAssets: Record<string, number> | string | undefined | null,
): Record<string, number> | undefined {
  if (!manualAssets) return undefined
  if (typeof manualAssets === "object") {
    return manualAssets
  }
  try {
    return JSON.parse(manualAssets)
  } catch {
    return undefined
  }
}

/**
 * Check if plan has manual assets with non-zero values.
 */
/**
 * Normalizes equity/cash/housing percentages to sum to exactly 100.
 * CPF (retirement fund) sits in the svc-position denominator but is not
 * mapped to any of the three plan buckets, so the raw values may sum < 100.
 * Housing is derived last to absorb rounding drift. A share below zero, as of
 * an overdraft, is no part of a plan's split.
 */
export function normalizeAllocation(
  equity: number,
  cash: number,
  housing: number,
): { equity: number; cash: number; housing: number } {
  const held = [equity, cash, housing].map((share) => Math.max(share, 0))
  const sum = held[0] + held[1] + held[2]
  if (sum === 0) return { equity: 0, cash: 0, housing: 0 }
  const e = Math.round((held[0] / sum) * 100)
  const c = Math.round((held[1] / sum) * 100)
  const h = 100 - e - c
  return { equity: e, cash: c, housing: h }
}

export function hasManualAssets(
  manualAssets: Record<string, number> | string | undefined | null,
): boolean {
  const parsed = parseManualAssets(manualAssets)
  if (!parsed) return false
  return Object.values(parsed).some((v) => v > 0)
}

// Pension/Policy FV projection for Assets tab
export interface PensionProjection {
  assetId: string
  assetName: string
  currentValue: number
  /** Null when it could not be projected: `notProjected` says why. */
  projectedValue: number | null
  notProjected?: string
  payoutAge: number
  currency: string
  category: string
  cpfLifePlan?: "STANDARD" | "BASIC" | "ESCALATING"
  monthlyPayout?: number
}

/**
 * What the policies that are not spendable pay in all, and what those that are
 * gain until they pay. Neither is known with a policy in it that could not be
 * projected; `notProjected` names the first and says why.
 */
export function pensionPayoutTotals(
  projections: PensionProjection[],
  spendableCategories: string[],
): {
  excluded: number | null
  gainOfSpendable: number | null
  notProjected: string | undefined
} {
  const spendable = (p: PensionProjection): boolean =>
    spendableCategories.includes(p.category)
  const failed = projections.find((p) => p.projectedValue === null)
  return {
    excluded: sumKnown(
      projections.filter((p) => !spendable(p)).map((p) => p.projectedValue),
    ),
    gainOfSpendable: sumKnown(
      projections
        .filter(spendable)
        .map((p) => lessKnown(p.projectedValue, p.currentValue)),
    ),
    notProjected:
      failed &&
      `${failed.assetName} could not be projected: ${failed.notProjected}`,
  }
}
