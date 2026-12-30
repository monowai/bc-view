import { useCallback, useState } from "react"
import type { MonteCarloResult } from "types/independence"
import type { PlanPropertyTerms } from "./usePlanPropertyChoice"
import {
  useMonteCarloSimulation,
  type UseMonteCarloSimulationProps,
} from "./useMonteCarloSimulation"
import { useRetest } from "./useRetest"

export const ITERATION_OPTIONS = [500, 1000, 2000, 5000]

export interface UseStressTestResult {
  result: MonteCarloResult | null
  isRunning: boolean
  error: Error | null
  iterations: number
  setIterations: (iterations: number) => void
  /** Runs the test with the chosen iterations. */
  run: () => void
}

/**
 * A stress test the reader starts, with the iterations they choose. One on the
 * page runs again when the scenario or the property choice changes.
 */
export function useStressTest({
  property,
  ...tested
}: Pick<
  UseMonteCarloSimulationProps,
  "plan" | "assets" | "scenario" | "isSharedPlan"
> & { property?: PlanPropertyTerms }): UseStressTestResult {
  const [iterations, setIterations] = useState(1000)
  const { result, isRunning, error, runSimulation } = useMonteCarloSimulation({
    ...tested,
    neverSellIlliquid: property?.request,
  })
  const run = useCallback(
    () => void runSimulation(iterations),
    [runSimulation, iterations],
  )
  useRetest(
    { scenario: tested.scenario, neverSell: property?.neverSell },
    !!result || isRunning,
    run,
  )
  return { result, isRunning, error, iterations, setIterations, run }
}
