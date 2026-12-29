import type { CompositeProjectionResult } from "types/independence"
import { fiStanding } from "./fiCalculations"

/**
 * The handful of numbers the composite plan page leads with.
 *
 * Extracted because the verdict block and the wealth chart both need them and
 * they must agree: a headline saying "FI at age 61" above a chart whose
 * crossing marker sits at 63 reads as a broken tool, and that is exactly what
 * two private copies of this arithmetic would eventually produce.
 *
 * Every figure here is either echoed straight from the projection or derived
 * from its own rows — nothing is re-modelled in the browser.
 */
export interface CompositeAnswers {
  /** The service's FI number (25× duration-weighted net spend); null without one. */
  fiNumber: number | null
  /** Distance to the FI number. Positive = still to go, negative = surplus. */
  gap: number | null
  /** True once liquid assets have reached the FI number. */
  isAchieved: boolean
  /** First projected age whose ending balance reaches the FI number. */
  fiCrossingAge: number | null
  /** Years from today to {@link fiCrossingAge}. */
  yearsToFi: number | null
  /**
   * First age the trajectory crosses back under the FI line after clearing it.
   * Worth saying out loud — "FI at 61" alone would be a half-truth.
   */
  dipBelowAge: number | null
  /** First age after {@link dipBelowAge} back at or over the FI line, if any. */
  recoveryAge: number | null
  /**
   * The owner is drawing down: their age has reached the retirement age
   * svc-retire resolved (the retired-on date, else the target age). Same test
   * the wealth page applies to a single plan. Saving framing — still to save,
   * the age the balance crosses the target — does not apply.
   */
  retired: boolean
}

/**
 * Derive the page's headline numbers from a composite projection.
 *
 * Scans `yearlyProjections` only, deliberately: those are the drawdown years
 * the FI number is defined against. `accumulationProjections` (pre-retirement)
 * are charted, but treating them as FI crossings would answer a different
 * question from the one the FI number asks.
 */
export function compositeAnswers(
  projection: CompositeProjectionResult | undefined,
  currentAge: number | undefined,
): CompositeAnswers | null {
  if (!projection) return null

  const standing = fiStanding(projection, {
    liquidAssets: projection.liquidAssets,
  })
  const fiNumber = standing?.fiNumber ?? 0
  const rows = projection.yearlyProjections ?? []

  // One predicate for every crossing. The headline age and the "dips below"
  // sentence used to carry separate copies of the `>= fiNumber` test, so
  // changing the rule in one place would have left them quietly answering
  // different questions.
  const reached = (r: (typeof rows)[number]): boolean =>
    r.endingBalance >= fiNumber
  const firstAbove = fiNumber > 0 ? rows.findIndex(reached) : -1
  const fiCrossingAge =
    firstAbove === -1 ? null : (rows[firstAbove].age ?? null)
  const dipIndex =
    firstAbove === -1
      ? -1
      : rows.findIndex((r, i) => i > firstAbove && !reached(r))
  const recoveryIndex =
    dipIndex === -1 ? -1 : rows.findIndex((r, i) => i > dipIndex && reached(r))
  const dipBelowAge = dipIndex === -1 ? null : (rows[dipIndex].age ?? null)
  const recoveryAge =
    recoveryIndex === -1 ? null : (rows[recoveryIndex].age ?? null)

  const ownerAge = projection.currentAge ?? currentAge
  const retired =
    projection.retirementAge != null &&
    ownerAge != null &&
    ownerAge >= projection.retirementAge

  return {
    fiNumber: standing?.fiNumber ?? null,
    gap: standing?.gapToFi ?? null,
    isAchieved: standing?.isAchieved ?? false,
    fiCrossingAge,
    yearsToFi:
      fiCrossingAge != null && currentAge != null
        ? fiCrossingAge - currentAge
        : null,
    dipBelowAge,
    recoveryAge,
    retired,
  }
}
