import type { RetirementPlan, WithdrawalOrder } from "types/independence"
import {
  parseExcludedPortfolioIds,
  parseExcludedRentalAssetIds,
  toPlanRequestPayload,
} from "@lib/independence/planHelpers"
import type { RentalIncomeData } from "../useUnifiedProjection"
import type { ScenarioState } from "./types"

/**
 * Caller-supplied context the ScenarioState alone can't carry: portfolio
 * filtering, derived asset totals, rental income, etc.
 */
export interface ScenarioPayloadCtx {
  plan: RetirementPlan
  selectedPortfolioIds: string[]
  displayCurrency?: string
  /** Monthly investment contribution amount (pre-retirement). */
  monthlyInvestment: number
  /** Defined contribution override (svc-retire calculates from contributions otherwise). */
  definedContribution?: number
  rentalIncome?: RentalIncomeData
  /** Liquid assets derived from live holdings (fallback when `scenario.liquidAssets` is null). */
  derivedLiquidAssets: number | null
  /** Non-spendable assets derived from live holdings. */
  derivedNonSpendableAssets: number | null
  /**
   * Set when the viewer doesn't own the plan. Omits `liquidAssets` /
   * `nonSpendableAssets` from the projection request so svc-retire's
   * shared-plan M2M path resolves the OWNER's holdings via svc-position
   * instead of accepting the viewer's caller-scoped totals.
   */
  isSharedPlan?: boolean
  /** Whether property is kept from sale for want of money; left out, as stored. */
  neverSellIlliquid?: boolean
  /** Request the optional ProjectionDebug block in the response. */
  includeDebug?: boolean
}

/**
 * The plan's own figures as the scenario has them; one the scenario does not
 * state is the plan's.
 */
export function scenarioPlanFigures(
  scenario: ScenarioState,
  plan: RetirementPlan,
): Pick<
  RetirementPlan,
  | "monthlyExpenses"
  | "pensionMonthly"
  | "socialSecurityMonthly"
  | "otherIncomeMonthly"
  | "inflationRate"
> {
  return {
    monthlyExpenses: scenario.monthlyExpenses ?? plan.monthlyExpenses,
    pensionMonthly: scenario.pensionMonthly ?? plan.pensionMonthly,
    socialSecurityMonthly:
      scenario.socialSecurityMonthly ?? plan.socialSecurityMonthly,
    otherIncomeMonthly: scenario.otherIncomeMonthly ?? plan.otherIncomeMonthly,
    inflationRate: scenario.inflation ?? plan.inflationRate,
  }
}

/**
 * Translates a ScenarioState + context into the JSON body posted to the
 * deterministic projection endpoint (`/api/independence/projection/{id}`)
 * and the Monte Carlo endpoint (`/api/independence/projection/{id}/monte-carlo`).
 * Backend accepts the same shape for both — see ProjectionRequest +
 * MonteCarloRequest in svc-retire.
 */
export function scenarioToPayload(
  scenario: ScenarioState,
  ctx: ScenarioPayloadCtx,
): Record<string, unknown> {
  const { equityReturnRate, cashReturnRate, housingReturnRate } =
    applyRealReturn(scenario, ctx.plan)

  const payload: Record<string, unknown> = {
    currency: ctx.plan.expensesCurrency,
    displayCurrency: ctx.displayCurrency,
    // A figure the scenario does not state is left out, never sent as 0.
    monthlyExpenses: scenario.monthlyExpenses ?? undefined,
    cashReturnRate,
    equityReturnRate,
    housingReturnRate,
    inflationRate: scenario.inflation ?? undefined,
    pensionMonthly: scenario.pensionMonthly ?? undefined,
    socialSecurityMonthly: scenario.socialSecurityMonthly ?? undefined,
    otherIncomeMonthly: scenario.otherIncomeMonthly ?? undefined,
    targetBalance: ctx.plan.targetBalance,
  }

  // Wealth Transfer: cash → investments. Translate the 0–100 slider into
  // explicit allocation overrides so svc-retire's blended-return calc
  // (and the FI gauges that read off it) react immediately. Slider at 0
  // means "don't send the overrides at all" — keeps the projection
  // request shape stable for the default case and lets a plan with no
  // cashAllocation set fall through to plan defaults.
  const shift =
    Math.max(0, Math.min(100, scenario.cashToInvestPercent ?? 0)) / 100
  if (shift > 0) {
    const movedCash = ctx.plan.cashAllocation * shift
    payload.cashAllocation = ctx.plan.cashAllocation - movedCash
    payload.equityAllocation = ctx.plan.equityAllocation + movedCash
  }

  // `portfolioIds` and `monthlyContribution` come from the viewer's own
  // holdings + contributions. On a shared plan svc-retire resolves the
  // OWNER's portfolios + contributions via the M2M path — sending the
  // viewer's values overrides that and re-introduces the leak (Mike's
  // 9 portfolios + his monthly investment land on Ruby's projection).
  if (!ctx.isSharedPlan) {
    payload.portfolioIds = ctx.selectedPortfolioIds
    // Without pay on the plan a 0 is no figure of its owner's, and would take
    // the place of what svc-retire finds the work scenario saves.
    const statesPay = ctx.plan.workingIncomeMonthly || ctx.plan.bonusMonthly
    if (ctx.monthlyInvestment || statesPay) {
      payload.monthlyContribution = ctx.monthlyInvestment
    }
  }

  // Age-related inputs come from the viewer's UserIndependenceSettings via
  // seedFromPlan — Mike's age, not Ruby's. Sending them on a shared plan
  // overrides the server's owner-scoped fallback (StartingStateResolver.kt
  // line 57: `request.currentAge ?: settings.yearOfBirth`) and the
  // resulting projection uses the VIEWER'S retirement timeline (Mike retired
  // already vs Ruby's 15 working years to go). Omit on the shared path —
  // svc-retire resolves them from plan-owner settings. Per-field dirty
  // tracking for legitimate what-if overrides is a follow-up.
  if (!ctx.isSharedPlan) {
    payload.currentAge = scenario.currentAge ?? undefined
    payload.retirementAge = scenario.retirementAge ?? undefined
    payload.lifeExpectancy = scenario.lifeExpectancy ?? undefined
  }

  // For owned plans the viewer's holdings are correct projection inputs;
  // for shared plans they belong to the viewer, NOT the plan owner — let
  // svc-retire resolve them server-side via the M2M + ?systemUserId path.
  if (!ctx.isSharedPlan) {
    // An amount that is not known is left out, never sent as less than is
    // held: svc-retire then reads the holdings and says what is missing.
    payload.liquidAssets =
      scenario.liquidAssets ?? ctx.derivedLiquidAssets ?? undefined
    payload.nonSpendableAssets = ctx.derivedNonSpendableAssets ?? undefined
  } else if (scenario.liquidAssets != null) {
    // Slider explicitly overrode liquid for what-if even on a shared plan.
    payload.liquidAssets = scenario.liquidAssets
  }

  if (ctx.definedContribution != null) {
    payload.definedContribution = ctx.definedContribution
  }
  // `rentalIncome` is computed from the viewer's PrivateAssetConfig
  // entries. Ruby has none locally — Mike's rental income would override
  // svc-retire's owner-scoped resolution. Omit on the shared path; server
  // resolves rental income from plan-owner's configs.
  if (!ctx.isSharedPlan && ctx.rentalIncome?.totalMonthlyInPlanCurrency) {
    payload.rentalIncomeMonthly = ctx.rentalIncome.totalMonthlyInPlanCurrency
  }
  if (ctx.neverSellIlliquid !== undefined) {
    payload.neverSellIlliquid = ctx.neverSellIlliquid
  }
  if (ctx.includeDebug) {
    payload.includeDebug = true
  }

  return payload
}

/**
 * Resolves the scenario's `realReturn` slider against the plan's per-asset
 * rates. When the slider is null, plan rates pass through unchanged. When
 * set, we shift cash + equity by the delta needed to land on the requested
 * blended nominal return (realReturn + inflation). Housing is left alone —
 * it represents non-investable (property) growth that the playground's
 * "real return" slider intentionally doesn't touch.
 */
export function applyRealReturn(
  scenario: ScenarioState,
  plan: RetirementPlan,
): {
  cashReturnRate: number
  equityReturnRate: number
  housingReturnRate: number
} {
  if (scenario.realReturn === null) {
    return {
      cashReturnRate: plan.cashReturnRate,
      equityReturnRate: plan.equityReturnRate,
      housingReturnRate: plan.housingReturnRate,
    }
  }

  // Anchor the delta against the plan's saved inflation, NOT the scenario's
  // inflation slider — otherwise moving the Inflation slider before the Real
  // Return slider would silently shift the real-return baseline and the
  // resulting cash + equity rates wouldn't correspond to the requested real
  // return any more.
  const planBlended = blendedReturnRate(plan)
  const targetNominalBlended = scenario.realReturn + plan.inflationRate
  const delta = targetNominalBlended - planBlended

  return {
    cashReturnRate: plan.cashReturnRate + delta,
    equityReturnRate: plan.equityReturnRate + delta,
    housingReturnRate: plan.housingReturnRate,
  }
}

/**
 * Optional plan-level edits pending in the Edit Plan Details modal — not
 * part of ScenarioState (they're plan-level filters/settings, not what-if
 * levers). When a field is absent/undefined here, the plan's own stored
 * value carries forward; pass `null`/omit entirely when there are no
 * pending edits.
 */
export interface PendingPlanExclusions {
  excludedPortfolioIds?: string[]
  excludedRentalAssetIds?: string[]
  /** Pending wrapper-pool drawdown order (svc-retire #153 scope item 1). */
  withdrawalOrder?: WithdrawalOrder
}

/**
 * Translates a ScenarioState + plan into the JSON body for the plan-root
 * PATCH (`/api/independence/plans/{id}`) issued by the scenario Save flow.
 *
 * svc-retire's PATCH /plans/{id} consumes a full PlanRequest: every field
 * absent from the body falls back to backend defaults (planningHorizonYears
 * 25, expensesCurrency "USD", feeRate 0, investmentTaxRate 0,
 * investmentAllocationPercent 0.80, working income/expenses/taxes/bonus 0)
 * and REPLACES the
 * stored value — see toPlanRequestPayload. This spreads that full-plan echo
 * and layers only the fields the scenario save actually intends to change:
 * name, the income/expense sliders, inflation, applyRealReturn's derived
 * rates, and pending exclusion edits.
 */
export function scenarioToPlanUpdatePayload(
  scenario: ScenarioState,
  plan: RetirementPlan,
  pendingExclusions?: PendingPlanExclusions | null,
): Record<string, unknown> {
  const rates = applyRealReturn(scenario, plan)
  return {
    ...toPlanRequestPayload(plan),
    name: plan.name,
    ...scenarioPlanFigures(scenario, plan),
    equityReturnRate: rates.equityReturnRate,
    cashReturnRate: rates.cashReturnRate,
    housingReturnRate: rates.housingReturnRate,
    excludedPortfolioIds:
      pendingExclusions?.excludedPortfolioIds ??
      parseExcludedPortfolioIds(plan.excludedPortfolioIds),
    excludedRentalAssetIds:
      pendingExclusions?.excludedRentalAssetIds ??
      parseExcludedRentalAssetIds(plan.excludedRentalAssetIds),
    // `?? null` mirrors toPlanRequestPayload's own normalization above, so
    // this override serialises identically to the full-plan echo rather
    // than diverging on undefined-vs-null once the key is overridden here.
    withdrawalOrder:
      pendingExclusions?.withdrawalOrder ?? plan.withdrawalOrder ?? null,
  }
}

/**
 * Weighted blended return of cash + equity allocations. Mirrors the
 * backend's `CalculationService.calculateBlendedReturnRate` so the slider's
 * delta math stays consistent.
 */
export function blendedReturnRate(plan: RetirementPlan): number {
  const investable = plan.cashAllocation + plan.equityAllocation
  if (investable <= 0) return 0
  const cashWeight = plan.cashAllocation / investable
  const equityWeight = plan.equityAllocation / investable
  return cashWeight * plan.cashReturnRate + equityWeight * plan.equityReturnRate
}
