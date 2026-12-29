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
 * What a lump sum policy comes to when it pays, worked out by svc-retire as a
 * plan does, from its premiums and any `startingBalance` in it today. Nothing
 * is asked for a policy with neither, that has no payout age still to come, or while the assumptions are not
 * known yet.
 */
export function useLumpSumPayout(
  policy: {
    monthlyContribution: number
    expectedReturnRate: number
    currentAge: number | undefined
    payoutAge: number | undefined
    startingBalance?: number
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
    (premiums.monthlyContribution > 0 || (premiums.startingBalance ?? 0) > 0)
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
