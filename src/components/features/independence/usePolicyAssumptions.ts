import {
  policyAssumptions,
  type PolicyAssumptions,
} from "@lib/independence/policyAssumptions"
import { useIndependenceSettings } from "./useIndependenceSettings"
import { usePrimaryPlan } from "./usePrimaryPlan"

/**
 * What the user's primary plan takes a policy's premiums to do, for a figure
 * shown beside no plan of its own. Undefined until plan and profile have
 * answered, so nothing is worked out twice.
 */
export function usePolicyAssumptions(): PolicyAssumptions | undefined {
  const { primaryPlan, journey, resolved } = usePrimaryPlan()
  const { settings, isLoading } = useIndependenceSettings()
  return resolved && !isLoading
    ? policyAssumptions(primaryPlan, journey, settings)
    : undefined
}
