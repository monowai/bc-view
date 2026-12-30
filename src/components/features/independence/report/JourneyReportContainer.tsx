import React, { useEffect, useRef } from "react"
import type {
  RetirementPlan,
  UserIndependenceSettings,
} from "types/independence"
import Alert from "@components/ui/Alert"
import ProjectionFailure from "@components/features/independence/ProjectionFailure"
import StagesNeedBirthDate from "@components/features/independence/StagesNeedBirthDate"
import Spinner from "@components/ui/Spinner"
import { useCompositeProjection } from "@components/features/independence/useCompositeProjection"
import { useCompositeMonteCarloSimulation } from "@components/features/independence/useCompositeMonteCarloSimulation"
import PlanWarnings from "../PlanWarnings"
import { reportSeed } from "@lib/independence/report/reportSeed"
import { stableStringify } from "@lib/independence/report/inputKey"
import type { AssetBreakdown } from "../useAssetBreakdown"
import {
  CompositeProjectionProvider,
  type CompositeProjectionValue,
} from "../composite/CompositeProjectionContext"
import JourneyReport from "./JourneyReport"

/**
 * Wires the journey report to live data: the same composite projection the
 * journey page reads, one seeded composite Monte Carlo run, and the composite
 * context the wealth chart needs.
 */
export interface JourneyReportContainerProps {
  /** The journey (IndependencePlan) id; seeds the stress test. */
  journeyId: string
  journeyName: string
  /** The journey's stage plans. */
  plans: RetirementPlan[]
  settings: UserIndependenceSettings | undefined
  assets: AssetBreakdown
  hideValues: boolean
}

export default function JourneyReportContainer({
  journeyId,
  journeyName,
  plans,
  settings,
  assets,
  hideValues,
}: JourneyReportContainerProps): React.ReactElement {
  const projectionState = useCompositeProjection(plans, settings, journeyId)
  const { result, neverSellIlliquid, isRunning, error, runSimulation } =
    useCompositeMonteCarloSimulation()
  const { projection, phases, displayCurrency, isSettled } = projectionState
  const { neverSell } = projectionState.property

  const seed = projection ? reportSeed(journeyId, projection.asOfDate) : null
  // One seeded run per distinct set of inputs; equal inputs never re-post.
  const inputKey =
    seed === null
      ? null
      : stableStringify({
          seed,
          phases,
          displayCurrency,
          neverSell,
        })
  const lastRunKey = useRef<string | null>(null)
  useEffect(() => {
    if (inputKey === null || seed === null) return
    if (lastRunKey.current === inputKey) return
    lastRunKey.current = inputKey
    void runSimulation({
      iterations: 1000,
      phases,
      displayCurrency,
      seed,
      neverSellIlliquid: neverSell,
    })
  }, [inputKey, seed, phases, displayCurrency, neverSell, runSimulation])

  const { error: projectionError, needsBirthDate } = projectionState
  if (isSettled && needsBirthDate) return <StagesNeedBirthDate />
  if (!isSettled || (!projection && !projectionError)) {
    return (
      <div className="py-12 text-center">
        <Spinner label="Preparing report..." size="lg" />
      </div>
    )
  }
  if (!projection) {
    return (
      <Alert>
        The journey could not be projected:{" "}
        {projectionError && <ProjectionFailure error={projectionError} />}
      </Alert>
    )
  }

  const contextValue: CompositeProjectionValue = {
    plans,
    ...projectionState,
    mc: { result, neverSellIlliquid, isRunning, error, run: runSimulation },
  }
  const stagePlans = projection.phases
    .map((ph) => plans.find((p) => p.id === ph.planId))
    .filter((p): p is RetirementPlan => p !== undefined)

  return (
    <CompositeProjectionProvider value={contextValue}>
      <PlanWarnings projection={projection} />
      <JourneyReport
        journeyName={journeyName}
        projection={projection}
        mc={result}
        neverSell={neverSell}
        seed={seed ?? undefined}
        mcError={error?.message ?? null}
        hideValues={hideValues}
        stagePlans={stagePlans}
        assets={assets}
        backHref={`/independence?plan=${encodeURIComponent(journeyId)}`}
      />
    </CompositeProjectionProvider>
  )
}
