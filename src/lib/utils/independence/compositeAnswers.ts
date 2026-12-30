import type { CompositeProjectionResult } from "types/independence"
import { fiStanding, yearsAgreeing } from "./fiCalculations"
import {
  dipBelowTarget,
  targetByAge,
  yearsOf,
  yearsOpening,
  type FiPoint,
} from "./fiTrajectory"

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
  /** The age the balance reaches the FI number; null when it never does. */
  fiCrossingAge: number | null
  /** Years from today to {@link fiCrossingAge}; null when not known. */
  yearsToFi: number | null
  /** The balance against the FI number, as the chart draws them. */
  points: FiPoint[]
  /** The FI number rises with prices, and each point is the start of its year. */
  isRising: boolean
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
 * The balance against the target, and the age the one reaches the other.
 *
 * svc-retire's age, and the lines that cross at it. An older one does not
 * answer it: then the drawdown years as they end, against today's number.
 */
function crossing(
  projection: CompositeProjectionResult,
  fiNumber: number | null,
  currentAge: number | undefined,
): Pick<CompositeAnswers, "points" | "isRising" | "fiCrossingAge"> {
  const { fiAchievementAge } = projection
  if (fiAchievementAge !== undefined) {
    const inflation =
      projection.fiInflationRate ??
      projection.phases[0]?.assumptions?.inflationRate
    return {
      points: yearsOpening(
        yearsOf(projection),
        targetByAge(fiNumber, inflation, currentAge),
      ),
      isRising: true,
      fiCrossingAge: fiAchievementAge,
    }
  }
  const points = (projection.yearlyProjections ?? []).map((row) => ({
    age: row.age,
    balance: row.endingBalance,
    target: fiNumber || null,
    closedYear: row.year,
  }))
  return {
    points,
    isRising: false,
    fiCrossingAge:
      points.find((p) => p.target !== null && p.balance >= p.target)?.age ??
      null,
  }
}

/** The page's headline numbers, from a composite projection. */
export function compositeAnswers(
  projection: CompositeProjectionResult | undefined,
  currentAge: number | undefined,
): CompositeAnswers | null {
  if (!projection) return null

  const standing = fiStanding(projection, {
    liquidAssets: projection.liquidAssets,
  })
  const fiNumber = standing?.fiNumber ?? null
  const ownerAge = projection.currentAge ?? currentAge
  const reached = crossing(projection, fiNumber, ownerAge)
  const { fiCrossingAge } = reached
  const yearsBetween =
    fiCrossingAge !== null && currentAge !== undefined
      ? fiCrossingAge - currentAge
      : null
  const retired =
    projection.retirementAge != null &&
    ownerAge != null &&
    ownerAge >= projection.retirementAge

  return {
    ...reached,
    ...dipBelowTarget(reached.points, fiCrossingAge),
    fiNumber,
    gap: standing?.gapToFi ?? null,
    isAchieved: standing?.isAchieved ?? false,
    yearsToFi:
      projection.realYearsToFi === undefined
        ? yearsBetween
        : yearsAgreeing(projection.realYearsToFi, ownerAge, fiCrossingAge),
    retired,
  }
}
