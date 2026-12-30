import useSwr from "swr"
import type { MonteCarloResponse, MonteCarloResult } from "types/independence"
import type { MonteCarloRun } from "@lib/independence/retiredBasis"
import { throwIfFailed } from "@utils/api/client/request"

/** Fixed seed: the dashboard figure must not wobble between page loads. */
export const DASHBOARD_SEED = 20261119

/**
 * Runs a simulation once per key, seeded with {@link DASHBOARD_SEED} and at the
 * server's default iterations. Nothing runs while `simulation` is null. It is
 * slow, so it is never re-run just because the window regained focus.
 */
export function useSeededMonteCarlo(simulation: MonteCarloRun | null): {
  monteCarlo: MonteCarloResult | null
  isLoading: boolean
  error: Error | undefined
} {
  const { data, isLoading, error } = useSwr<MonteCarloResult, Error>(
    simulation?.key ?? null,
    async () => {
      if (!simulation) throw new Error("No simulation to run")
      const res = await simulation.run(DASHBOARD_SEED)
      await throwIfFailed(res, "Failed to run Monte Carlo simulation")
      const body: MonteCarloResponse = await res.json()
      return body.data
    },
    { revalidateOnFocus: false },
  )
  return { monteCarlo: data ?? null, isLoading, error }
}
