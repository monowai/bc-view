import type { CompositeProjectionResult } from "types/independence"
import { usePrimaryPlan } from "@components/features/independence/usePrimaryPlan"
import { useJourneyProjection } from "@components/features/wealth/useJourneyProjection"
import { useSeededMonteCarlo } from "@components/features/wealth/useSeededMonteCarlo"
import { journeyMonteCarlo } from "@lib/independence/retiredBasis"

/**
 * The primary journey's projection, then its test against simulated markets.
 * The journey is projected once its landing plan is known, so it is asked for
 * in one currency only; the test starts once there is a projection and holds
 * nothing else up.
 */
export function useHomeIndependence(): {
  projection: CompositeProjectionResult | null
  /** The journey's stored choice never to sell property for want of money. */
  neverSell: boolean
  /** The projection will not arrive. */
  failed: boolean
  /** Why not, where the service said. */
  reason: string | undefined
  /** Null until there is a projection to test. */
  test: { successRate: number | undefined; failed: boolean } | null
} {
  const { primaryPlan, journey, resolved } = usePrimaryPlan()
  const { projection, error } = useJourneyProjection(
    resolved ? journey : undefined,
    primaryPlan,
  )
  const simulation =
    journey && projection ? journeyMonteCarlo(journey, projection) : null
  const { monteCarlo, error: testError } = useSeededMonteCarlo(simulation)
  return {
    projection,
    neverSell: journey?.neverSellIlliquid ?? false,
    failed: error !== undefined || (resolved && !journey),
    reason: error?.message,
    test: simulation
      ? {
          successRate: monteCarlo?.successRate,
          failed: testError !== undefined,
        }
      : null,
  }
}
