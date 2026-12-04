import React from "react"
import ScenarioList from "./ScenarioList"
import { useCompositeProjectionContext } from "../composite/CompositeProjectionContext"
import { landingPlan } from "@lib/independence/journeyPhases"

/**
 * Work: the scenarios, each saying whether this plan runs on it.
 *
 * Rendered inside the composite provider, the one writer of
 * `journey.workScenarioId`, so "Use in this plan" saves through it. Choosing
 * the current scenario stores no id, so the plan follows whichever is current.
 */
export default function WorkingYearsSection(): React.ReactElement {
  const { plans, compositeWorkScenarioId, setCompositeWorkScenarioId } =
    useCompositeProjectionContext()

  return (
    <ScenarioList
      // Journey-scoped: with a primary per journey (svc-retire#248),
      // searching every owned row defaults the currency to whichever
      // journey happens to sort first.
      defaultCurrency={landingPlan(plans)?.expensesCurrency}
      usedScenarioId={compositeWorkScenarioId}
      onUse={(scenario) =>
        setCompositeWorkScenarioId(scenario.isCurrent ? undefined : scenario.id)
      }
    />
  )
}
