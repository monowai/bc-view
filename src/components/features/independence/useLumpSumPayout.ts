import useSwr from "swr"
import type { PolicyAssumptions } from "@lib/independence/policyAssumptions"
import {
  lumpSumProjectionUrl,
  projectLumpSum,
} from "@utils/api/client/independence"
import type {
  LumpSumProjection,
  LumpSumProjectionRequest,
} from "types/independence"

/**
 * What the premiums of a lump sum policy come to when it pays, worked out by
 * svc-retire as a plan does. Nothing is asked for a policy that takes no
 * premium, has no payout age still to come, or while the assumptions are not
 * known yet.
 */
export function useLumpSumPayout(
  policy: {
    monthlyContribution: number
    expectedReturnRate: number
    currentAge: number | undefined
    payoutAge: number | undefined
  },
  assumptions: PolicyAssumptions | undefined,
): {
  payout: LumpSumProjection | undefined
  isLoading: boolean
  error: Error | undefined
} {
  const { currentAge, payoutAge, ...premiums } = policy
  const paysLater =
    currentAge !== undefined &&
    payoutAge !== undefined &&
    payoutAge > currentAge &&
    premiums.monthlyContribution > 0
  const { data, isLoading, error } = useSwr<LumpSumProjection, Error>(
    paysLater && assumptions
      ? [
          lumpSumProjectionUrl,
          { ...premiums, currentAge, payoutAge, ...assumptions },
        ]
      : null,
    ([, request]: [string, LumpSumProjectionRequest]) =>
      projectLumpSum(request),
  )
  return {
    payout: data,
    isLoading: isLoading || (paysLater && !assumptions),
    error,
  }
}
