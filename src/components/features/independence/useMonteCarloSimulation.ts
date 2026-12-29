import { useState, useCallback, useRef } from "react"
import {
  RetirementPlan,
  MonteCarloResult,
  MonteCarloResponse,
} from "types/independence"
import {
  scenarioToPayload,
  type ScenarioPayloadCtx,
} from "./scenario/scenarioToPayload"
import { DEFAULT_SCENARIO_STATE, type ScenarioState } from "./scenario/types"
import { AssetBreakdown } from "./useAssetBreakdown"
import { RentalIncomeData } from "./useUnifiedProjection"
import { runMonteCarlo } from "@utils/api/client/independence"
import { throwIfFailed } from "@utils/api/client/request"

export interface UseMonteCarloSimulationProps {
  plan: RetirementPlan | undefined
  assets: AssetBreakdown
  monthlyInvestment?: number
  /** Unified scenario state — same shape as useUnifiedProjection. */
  scenario?: ScenarioState
  rentalIncome?: RentalIncomeData
  displayCurrency?: string
  /**
   * The plan is someone else's: its owner's ages and holdings are left for
   * svc-retire to read, as in useUnifiedProjection.
   */
  isSharedPlan?: boolean
  /**
   * True keeps property from being sold for want of money, false lets it be
   * sold. Left out, svc-retire uses the stored choice.
   */
  neverSellIlliquid?: boolean
  /**
   * Fixed RNG seed. Same seed + same inputs = same result; used by the
   * Independence report so its stress test is reproducible.
   */
  seed?: number
}

interface UseMonteCarloSimulationResult {
  result: MonteCarloResult | null
  isRunning: boolean
  error: Error | null
  runSimulation: (iterations?: number) => Promise<void>
}

/**
 * Hook for running Monte Carlo simulations on-demand.
 *
 * Unlike useUnifiedProjection which auto-calculates, this hook exposes a
 * runSimulation() callback that must be triggered explicitly since
 * simulations are computationally expensive. Both hooks share the same
 * ScenarioState → payload translation via `scenarioToPayload`.
 */
export function useMonteCarloSimulation({
  plan,
  assets,
  monthlyInvestment = 0,
  scenario = DEFAULT_SCENARIO_STATE,
  rentalIncome,
  displayCurrency,
  isSharedPlan = false,
  neverSellIlliquid,
  seed,
}: UseMonteCarloSimulationProps): UseMonteCarloSimulationResult {
  const [result, setResult] = useState<MonteCarloResult | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  // Each run takes a ticket; only the latest ticket may write state, so a
  // slow earlier request cannot overwrite the result of a later one.
  const latestRun = useRef(0)

  const runSimulation = useCallback(
    async (iterations: number = 1000): Promise<void> => {
      if (!plan || !assets.hasAssets) return

      const run = ++latestRun.current
      setIsRunning(true)
      setError(null)

      try {
        const ctx: ScenarioPayloadCtx = {
          plan,
          selectedPortfolioIds: [], // Monte Carlo doesn't filter portfolios
          displayCurrency,
          monthlyInvestment,
          rentalIncome,
          derivedLiquidAssets: assets.liquidAssets,
          derivedNonSpendableAssets: assets.nonSpendableAssets,
          isSharedPlan,
          neverSellIlliquid,
        }
        const requestBody: Record<string, unknown> = {
          ...scenarioToPayload(scenario, ctx),
          iterations,
        }
        if (seed !== undefined) {
          requestBody.seed = seed
        }

        const response = await runMonteCarlo(plan.id, requestBody)

        await throwIfFailed(response, "Failed to run Monte Carlo simulation")

        const data: MonteCarloResponse = await response.json()
        if (run !== latestRun.current) return
        setResult(data.data)
      } catch (err) {
        if (run !== latestRun.current) return
        console.error("Monte Carlo simulation failed:", err)
        setError(err instanceof Error ? err : new Error(String(err)))
      } finally {
        if (run === latestRun.current) setIsRunning(false)
      }
    },
    [
      plan,
      assets,
      monthlyInvestment,
      rentalIncome,
      scenario,
      displayCurrency,
      isSharedPlan,
      neverSellIlliquid,
      seed,
    ],
  )

  return { result, isRunning, error, runSimulation }
}
