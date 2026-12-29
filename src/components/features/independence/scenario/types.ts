/**
 * Unified scenario state used by the sticky ScenarioBar to model what-if
 * questions across the projection, Stress Test (Monte Carlo) and Wealth-tab
 * views.
 *
 * All values are absolute (playground-style). `null` is never 0: it means the
 * scenario states no figure, so a request leaves the field out and svc-retire
 * uses what is stored. For two fields it is the normal state:
 *
 *   - `liquidAssets: null` — keep the live holdings-derived figure.
 *   - `realReturn: null` — keep the plan's per-asset return rates as-is.
 *
 * The old two-shape model (WhatIfAdjustments + ScenarioOverrides) collapsed
 * into this single state. See scenarioToPayload.ts for the translation to
 * the backend projection / Monte Carlo request body.
 */
export interface ScenarioState {
  /** Absolute current age. Seeded from `settings.yearOfBirth`. */
  currentAge: number | null
  /** Absolute target retirement age. Seeded from the owner's settings; null when they set none. */
  retirementAge: number | null
  /** Absolute life expectancy. Seeded from `settings.lifeExpectancy`. */
  lifeExpectancy: number | null
  /**
   * Liquid (spendable) assets override in plan currency. `null` means use
   * the value derived from live holdings via `useAssetBreakdown`.
   */
  liquidAssets: number | null
  /** Absolute monthly expenses in plan currency. */
  monthlyExpenses: number | null
  /** Absolute monthly pension income (plan.pensionMonthly). */
  pensionMonthly: number | null
  /** Absolute monthly government benefits (plan.socialSecurityMonthly). */
  socialSecurityMonthly: number | null
  /** Absolute monthly other income (plan.otherIncomeMonthly). */
  otherIncomeMonthly: number | null
  /**
   * Target blended real return as a decimal (e.g. 0.04 for 4%). `null` keeps
   * the plan's per-asset rates untouched. When set, the payload builder
   * shifts cash + equity rates by the delta needed to hit this target
   * blended nominal return (real + inflation).
   */
  realReturn: number | null
  /** Absolute inflation rate as a decimal (e.g. 0.025 for 2.5%). */
  inflation: number | null
  /**
   * Wealth Transfer slider: how much of the plan's CASH allocation gets
   * shifted into EQUITY for this scenario. 0 = leave allocations at the
   * saved plan values; 100 = move every dollar of cash into equities.
   * Drives a single (cashAllocation / equityAllocation) override pair on
   * the projection request — backend recomputes the blended return and
   * the headline FI gauges from there. Housing is untouched. Future
   * siblings (OA → SA, ETF → CPF VC, etc.) will live alongside this
   * field once we generalise into a `wealthTransfers[]` shape.
   */
  cashToInvestPercent: number
}

/** A scenario not filled in from a plan yet: it states nothing. */
export const DEFAULT_SCENARIO_STATE: ScenarioState = {
  currentAge: null,
  retirementAge: null,
  lifeExpectancy: null,
  liquidAssets: null,
  monthlyExpenses: null,
  pensionMonthly: null,
  socialSecurityMonthly: null,
  otherIncomeMonthly: null,
  realReturn: null,
  inflation: null,
  cashToInvestPercent: 0,
}
