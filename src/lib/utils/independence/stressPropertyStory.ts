import type {
  CompositeProjectionResult,
  MonteCarloResult,
} from "types/independence"
import { formatShare } from "@lib/formatters"

/** Label for the share of markets that ran out, when nothing more is known. */
export const RAN_OUT = "Ran out"

export interface StressPropertyStory {
  /** Label for the share of markets that ran out. */
  ranOutLabel: string
  /** What happened to the property across the markets; null without one. */
  note: string | null
}

/**
 * What a stress run did with the owner's property, in words.
 *
 * Under "never sell" svc-retire counts a market as run out when savings hit
 * zero with the property still owned, so "Ran out" on its own read as broke.
 * The label says it was savings, and the note says the property was kept.
 * When sales are allowed the note says how often and when, and that "Ran out"
 * is what is left after the sale.
 */
export function stressPropertyStory(
  result: MonteCarloResult,
  {
    neverSell,
    projection,
  }: { neverSell: boolean; projection: CompositeProjectionResult },
): StressPropertyStory {
  // A sale proves a property even where the projection carried no value for it.
  const hasProperty =
    result.liquidatedCount > 0 ||
    projection.yearlyProjections.some((r) => (r.housingValue ?? 0) > 0)
  if (!hasProperty) {
    return { ranOutLabel: RAN_OUT, note: null }
  }

  const ranOut = result.depletionAgeDistribution.depletedCount > 0
  if (neverSell) {
    return {
      ranOutLabel: "Savings ran out",
      note: ranOut
        ? "Your property was kept in every market. Where savings ran out, you still own it — this test did not sell it to keep going."
        : "Your property was kept in every market, and savings covered spending in all of them.",
    }
  }

  if (result.liquidatedCount === 0) {
    return {
      ranOutLabel: RAN_OUT,
      note: ranOut
        ? "Your property was never sold."
        : "Your property was never sold — savings covered spending in every market.",
    }
  }

  const when =
    result.medianLiquidationAge != null
      ? `, typically around age ${result.medianLiquidationAge}`
      : ""
  const sold = `Property sold to cover spending in ${formatShare(result.liquidatedCount, result.iterations)} of markets${when}.`
  return {
    ranOutLabel: RAN_OUT,
    note: ranOut
      ? `${sold} "${RAN_OUT}" counts markets where the money ran out even after the sale.`
      : sold,
  }
}
