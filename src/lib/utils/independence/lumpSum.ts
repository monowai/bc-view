import type { LumpSumProjection } from "types/independence"

/**
 * Whether `payout` grew from the balance in the policy today: then its parts
 * leave that balance over. An older svc-retire counts only the premiums.
 */
export const countsBalance = (
  payout: LumpSumProjection,
  balance: number,
): boolean =>
  payout.projectedPayout - payout.totalContributions - payout.interestEarned >
  balance / 2
