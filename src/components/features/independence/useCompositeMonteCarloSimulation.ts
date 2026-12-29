import { useCallback, useRef, useState } from "react"
import type {
  CompositePhase,
  MonteCarloResponse,
  MonteCarloResult,
} from "types/independence"
import { runCompositeMonteCarlo } from "@utils/api/client/independence"

export interface CompositeMonteCarloRunArgs {
  iterations: number
  phases: CompositePhase[]
  displayCurrency: string
  seed?: number
  /** True keeps property from being sold for want of money, false lets it be sold. */
  neverSellIlliquid?: boolean
}

export interface UseCompositeMonteCarloSimulationResult {
  result: MonteCarloResult | null
  /** Whether {@link result} ran with the property held back from sale. */
  neverSellIlliquid: boolean
  isRunning: boolean
  error: Error | null
  runSimulation: (args: CompositeMonteCarloRunArgs) => Promise<void>
}

/**
 * Hook for running composite Monte Carlo simulations on-demand against
 * `POST /composite/monte-carlo`.
 *
 * The return shape mirrors {@link useMonteCarloSimulation} so components
 * (e.g. `MonteCarloResultView`) can consume either interchangeably.
 */
export function useCompositeMonteCarloSimulation(): UseCompositeMonteCarloSimulationResult {
  const [result, setResult] = useState<MonteCarloResult | null>(null)
  const [ranNeverSell, setRanNeverSell] = useState(false)
  const [isRunning, setIsRunning] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  // Each run takes a ticket; only the latest ticket may write state, so a
  // slow earlier request cannot overwrite the result of a later one.
  const latestRun = useRef(0)

  const runSimulation = useCallback(
    async ({
      iterations,
      phases,
      displayCurrency,
      seed,
      neverSellIlliquid,
    }: CompositeMonteCarloRunArgs): Promise<void> => {
      if (phases.length === 0) return

      const run = ++latestRun.current
      setIsRunning(true)
      setError(null)

      try {
        const requestBody: Record<string, unknown> = {
          displayCurrency,
          phases,
          iterations,
        }
        if (seed !== undefined) {
          requestBody.seed = seed
        }
        if (neverSellIlliquid !== undefined) {
          requestBody.neverSellIlliquid = neverSellIlliquid
        }

        const response = await runCompositeMonteCarlo(requestBody)

        if (run !== latestRun.current) return
        if (!response.ok) {
          const errData = await response.json().catch(() => ({}))
          const message =
            errData.message ||
            `Composite Monte Carlo simulation failed (${response.status})`
          setError(new Error(message))
          return
        }

        const data: MonteCarloResponse = await response.json()
        if (run !== latestRun.current) return
        setResult(data.data)
        setRanNeverSell(neverSellIlliquid ?? false)
      } catch (err) {
        if (run !== latestRun.current) return
        setError(err instanceof Error ? err : new Error(String(err)))
      } finally {
        if (run === latestRun.current) setIsRunning(false)
      }
    },
    [],
  )

  return {
    result,
    neverSellIlliquid: ranNeverSell,
    isRunning,
    error,
    runSimulation,
  }
}

export default useCompositeMonteCarloSimulation
