import type {
  CompositeProjectionResult,
  RetirementProjection,
  YearlyPercentileBand,
} from "types/independence"

/** True once the plan owner has reached the plan's retirement age. */
export function isRetired(projection: RetirementProjection | null): boolean {
  const currentAge = projection?.planInputs?.currentAge
  const retirementAge = projection?.planInputs?.retirementAge
  if (currentAge == null || retirementAge == null) return false
  return currentAge >= retirementAge
}

/**
 * True once the journey's owner has reached its retirement age. Both ages are
 * svc-retire's own; without them the journey is not known to be retired.
 */
export function isJourneyRetired(
  projection: CompositeProjectionResult | null | undefined,
): boolean {
  const currentAge = projection?.currentAge
  const retirementAge = projection?.retirementAge
  if (currentAge == null || retirementAge == null) return false
  return currentAge >= retirementAge
}

/**
 * This year's planned draw on the liquid pot: expenses less guaranteed
 * income, as svc-retire projects it. The retirement rows start at the
 * retirement age, which for someone retired years ago is in the past, so
 * take the row for the owner's current age. Undefined when the projection
 * has no rows: the draw is unknown, not nothing.
 */
export function plannedAnnualDrawdown(
  projection: RetirementProjection,
): number | undefined {
  const rows = projection.yearlyProjections
  const currentAge = projection.planInputs?.currentAge
  const row = rows.find((y) => y.age != null && y.age === currentAge) ?? rows[0]
  return row?.withdrawals
}

/**
 * First age at which the median and the bottom-10% simulated paths run dry.
 * Null means that path lasts the whole horizon.
 */
export function moneyLastsTo(bands: YearlyPercentileBand[]): {
  median: number | null
  badCase: number | null
} {
  const firstDry = (pick: (b: YearlyPercentileBand) => number): number | null =>
    bands.find((b) => b.age != null && pick(b) <= 0)?.age ?? null
  return { median: firstDry((b) => b.p50), badCase: firstDry((b) => b.p10) }
}
