import type {
  CompositePhase,
  CompositeProjectionResult,
  DrawStatus,
  IndependencePlan,
  RetirementProjection,
} from "types/independence"
import {
  compositeMonteCarloUrl,
  monteCarloUrl,
  runCompositeMonteCarlo,
  runMonteCarlo,
} from "@utils/api/client/independence"
import { parseJourneyPhases } from "@lib/independence/journeyPhases"
import { plannedAnnualDrawdown } from "@lib/independence/retiredMetrics"

/**
 * What the retired tiles report on: the journey, or one phase projected alone
 * for an account that has no journey.
 */
export interface RetiredBasis {
  /** Currency of {@link liquidAssets} and {@link plannedAnnualDraw}. */
  currency: string
  liquidAssets: number
  /** This year's planned draw on the liquid pot; undefined when not known. */
  plannedAnnualDraw: number | undefined
  /**
   * svc-retire's verdict on this year's draw. Only a journey's projection
   * carries one: undefined for a phase alone, null when the journey's
   * projection sent none.
   */
  drawStatus: DrawStatus | null | undefined
  lifeExpectancy: number | undefined
  /** The phase plan whose expenses are the current budget. */
  budgetPlanId: string | undefined
  /**
   * Currency the budget plan's expenses are priced in. A journey reports in
   * its display currency while each phase budgets in its own. Undefined when
   * the projection does not say: the budget is then not comparable.
   */
  budgetCurrency: string | undefined
  /** Identifies the simulation: a new key is a new run. */
  monteCarloKey: readonly unknown[]
  runMonteCarlo: (seed: number) => Promise<Response>
}

/** A Monte Carlo simulation: what identifies it, and how to run it. */
export interface MonteCarloRun {
  /** A new key is a new run. */
  key: readonly unknown[]
  run: (seed: number) => Promise<Response>
}

/**
 * The journey's simulation, in the currency and from the liquid pot svc-retire
 * projected it with. The same request whether the owner works or has retired.
 */
export function journeyMonteCarlo(
  journey: IndependencePlan,
  projection: Pick<
    CompositeProjectionResult,
    "displayCurrency" | "liquidAssets"
  >,
): MonteCarloRun {
  const phases = parseJourneyPhases(journey)
  const { displayCurrency, liquidAssets } = projection
  return {
    key: [
      compositeMonteCarloUrl,
      journey.id,
      journey.phases,
      displayCurrency,
      journey.workScenarioId,
      journey.neverSellIlliquid,
      liquidAssets,
    ],
    run: (seed) =>
      runCompositeMonteCarlo({
        displayCurrency,
        phases,
        ...(journey.workScenarioId
          ? { workScenarioId: journey.workScenarioId }
          : {}),
        neverSellIlliquid: journey.neverSellIlliquid,
        seed,
      }),
  }
}

/**
 * One phase, projected alone for the whole horizon. `neverSellIlliquid` is what
 * `unlinkedPlanChoice` says of it; left out, svc-retire uses the stored choice.
 */
export function phaseRetiredBasis(
  projection: RetirementProjection,
  neverSellIlliquid?: boolean,
): RetiredBasis {
  const { planId, currency, liquidAssets } = projection
  const nonSpendableAssets = projection.totalAssets - liquidAssets
  return {
    currency,
    liquidAssets,
    plannedAnnualDraw: plannedAnnualDrawdown(projection),
    drawStatus: undefined,
    lifeExpectancy: projection.planInputs?.lifeExpectancy,
    budgetPlanId: planId,
    budgetCurrency: currency,
    monteCarloKey: [
      monteCarloUrl(planId),
      currency,
      liquidAssets,
      nonSpendableAssets,
      neverSellIlliquid,
    ],
    runMonteCarlo: (seed) =>
      runMonteCarlo(planId, {
        currency,
        liquidAssets,
        nonSpendableAssets,
        neverSellIlliquid,
        seed,
      }),
  }
}

/**
 * The phase the owner is in: the latest to have started by their age. The
 * earliest phase when the age is unknown or comes before all of them.
 */
function currentPhase(
  phases: CompositePhase[],
  currentAge: number | undefined,
): CompositePhase | undefined {
  const ordered = [...phases].sort((a, b) => a.fromAge - b.fromAge)
  const started =
    currentAge == null
      ? []
      : ordered.filter((phase) => phase.fromAge <= currentAge)
  return started[started.length - 1] ?? ordered[0]
}

/**
 * The journey as svc-retire projected it. Every figure is the backend's; the
 * budget is that of the phase the owner is in now.
 */
export function journeyRetiredBasis(
  journey: IndependencePlan,
  projection: CompositeProjectionResult,
  lifeExpectancy: number | undefined,
): RetiredBasis {
  const phases = parseJourneyPhases(journey)
  const { displayCurrency, liquidAssets, currentAge } = projection
  const monteCarlo = journeyMonteCarlo(journey, projection)
  const currentRow = projection.yearlyProjections.find(
    (row) => row.age === currentAge,
  )
  const budgetPlanId =
    currentRow?.planId ?? currentPhase(phases, currentAge)?.planId
  // The phase's own currency as svc-retire echoes it; unknown when the
  // projection does not name the phase. The display currency is not assumed.
  const budgetCurrency = projection.phases.find(
    (phase) => phase.planId === budgetPlanId,
  )?.expensesCurrency
  return {
    currency: displayCurrency,
    liquidAssets,
    plannedAnnualDraw: projection.plannedAnnualDraw,
    drawStatus: projection.drawStatus ?? null,
    lifeExpectancy,
    budgetPlanId,
    budgetCurrency,
    monteCarloKey: monteCarlo.key,
    runMonteCarlo: monteCarlo.run,
  }
}
