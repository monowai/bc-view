import { useCallback } from "react"
import type { KeyedMutator } from "swr"
import type { PlanResponse, RetirementPlan } from "types/independence"
import { useIndependencePlans } from "@hooks/useIndependencePlans"
import {
  planJourney,
  unlinkedPlanChoice,
} from "@lib/independence/journeyPhases"
import { toPlanRequestPayload } from "@lib/independence/planHelpers"
import { updatePlan } from "@utils/api/client/independence"
import { throwIfFailed } from "@utils/api/client/request"
import { usePropertyChoice, type PropertyChoice } from "./usePropertyChoice"

/** The property choice one plan is worked out with. */
export interface PlanPropertyChoice {
  /** Property is never sold for want of money. */
  neverSell: boolean
  /**
   * What a request says; undefined when svc-retire finds the choice where it
   * is stored.
   */
  request: boolean | undefined
  /** The plan's own choice, to change; undefined when it is not changed here. */
  own: PropertyChoice | undefined
  /** The journey that makes the choice instead. */
  journeyId: string | undefined
}

/** What a projection or a stress test needs to know of the choice. */
export type PlanPropertyTerms = Pick<
  PlanPropertyChoice,
  "neverSell" | "request"
>

/**
 * The property choice for a plan on its own page. A plan shown under a journey
 * follows that journey's choice. Undefined when the choice cannot be seen: the
 * journey is someone else's.
 */
export function usePlanPropertyChoice({
  plan,
  isSharedPlan,
  mutatePlan,
}: {
  plan: RetirementPlan | undefined
  isSharedPlan: boolean
  mutatePlan: KeyedMutator<PlanResponse>
}): PlanPropertyChoice | undefined {
  const { plans: journeys } = useIndependencePlans()

  const save = useCallback(
    async (neverSellIlliquid: boolean): Promise<void> => {
      if (!plan) return
      // Full-plan echo: svc-retire's PATCH defaults what it does not receive.
      const response = await updatePlan(plan.id, {
        ...toPlanRequestPayload(plan),
        neverSellIlliquid,
      })
      await throwIfFailed(response, "Failed to save the property choice")
      await mutatePlan(await response.json(), false)
    },
    [plan, mutatePlan],
  )
  const own = usePropertyChoice({
    owner: plan?.id ?? "",
    stored: plan?.neverSellIlliquid,
    save,
  })

  if (!plan) return undefined
  // The viewer's journeys say nothing of a plan someone shared with them.
  const journey = isSharedPlan ? undefined : planJourney(plan, journeys)
  if (journey) {
    return {
      neverSell: journey.neverSellIlliquid ?? false,
      request: unlinkedPlanChoice(plan, journey),
      own: undefined,
      journeyId: journey.id,
    }
  }
  if (plan.independencePlanId) return undefined
  const { neverSell } = own
  return {
    neverSell,
    request: neverSell === plan.neverSellIlliquid ? undefined : neverSell,
    own: isSharedPlan ? undefined : own,
    journeyId: undefined,
  }
}
