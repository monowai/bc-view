import React from "react"
import Spinner from "@components/ui/Spinner"
import { useLumpSumPayout } from "@components/features/independence/useLumpSumPayout"
import { usePolicyAssumptions } from "@components/features/independence/usePolicyAssumptions"
import type { LumpSumProjection } from "types/independence"

const amount = (value: number): string =>
  `$${Math.round(value).toLocaleString()}`

/**
 * Whether `payout` grew from the balance in the policy today: then its parts
 * leave that balance over. An older svc-retire counts only the premiums.
 */
const countsBalance = (payout: LumpSumProjection, balance: number): boolean =>
  payout.projectedPayout - payout.totalContributions - payout.interestEarned >
  balance / 2

interface LumpSumPayoutProps {
  /** Undefined while the profile has no year of birth. */
  currentAge: number | undefined
  payoutAge: number
  monthlyContribution: number
  /** What is in the policy today; null when not known. */
  currentBalance: number | null
  /** Decimal fraction. */
  expectedReturnRate: number
  /** How often the premium is entered, to ask for it in those words. */
  contributionFrequency: "MONTHLY" | "ANNUAL"
}

/** What a lump sum policy is projected to pay, beside what goes into it. */
export default function LumpSumPayout({
  currentAge,
  payoutAge,
  monthlyContribution,
  currentBalance,
  expectedReturnRate,
  contributionFrequency,
}: LumpSumPayoutProps): React.ReactElement {
  const { payout, isLoading, error } = useLumpSumPayout(
    {
      currentAge,
      payoutAge,
      monthlyContribution,
      expectedReturnRate,
      ...(currentBalance !== null && { startingBalance: currentBalance }),
    },
    usePolicyAssumptions(),
  )

  const body = (): React.ReactElement => {
    if (currentAge === undefined) {
      return (
        <p className="text-green-700 text-xs">
          <i className="fas fa-info-circle mr-1"></i>
          {"Set yearOfBirth in your Profile to see projected payout."}
        </p>
      )
    }
    if (isLoading) {
      return (
        <div className="flex items-center justify-center py-2">
          <Spinner className="mr-2 text-green-700" />
          <span className="text-green-700 text-sm">{"Loading..."}</span>
        </div>
      )
    }
    if (payout) {
      const counted =
        currentBalance !== null && countsBalance(payout, currentBalance)
      return (
        <div className="space-y-2">
          <div className="flex justify-between items-center">
            <span className="text-green-700">{`At age ${payoutAge}:`}</span>
            <span className="text-green-800 font-bold text-lg">
              {amount(payout.projectedPayout)}
            </span>
          </div>
          <div className="text-xs text-green-700 space-y-1">
            <div className="flex justify-between">
              <span>{"Years to maturity:"}</span>
              <span>{payout.yearsToMaturity}</span>
            </div>
            {counted && (
              <div className="flex justify-between">
                <span>{"In it today:"}</span>
                <span>{amount(currentBalance)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>{"Total contributions:"}</span>
              <span>{amount(payout.totalContributions)}</span>
            </div>
            {payout.interestEarned > 0 && (
              <div className="flex justify-between">
                <span>{"Interest earned:"}</span>
                <span>{amount(payout.interestEarned)}</span>
              </div>
            )}
            {currentBalance === null && (
              <p>{"Leaves out today's balance, which is not known."}</p>
            )}
            {!!currentBalance && !counted && (
              <p>{`Leaves out today's balance of ${amount(currentBalance)}.`}</p>
            )}
          </div>
        </div>
      )
    }
    if (error) {
      return (
        <p className="text-red-600 text-xs">
          <i className="fas fa-exclamation-triangle mr-1"></i>
          {`Projection failed: ${error.message}. Adjust the contribution or return rate and the projection will retry.`}
        </p>
      )
    }
    return (
      <p className="text-green-700 text-xs">
        {monthlyContribution <= 0
          ? `Enter ${contributionFrequency === "ANNUAL" ? "annual" : "monthly"} contribution on the Planning tab to see projected payout.`
          : "Adjusting projection inputs on the Planning tab will refresh this view automatically."}
      </p>
    )
  }

  return (
    <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-sm space-y-3">
      <div className="flex items-center justify-between">
        <label className="text-green-700 font-medium">
          <i className="fas fa-calculator mr-2"></i>
          {"Projected Payout at Independence"}
        </label>
        {currentAge !== undefined && (
          <span className="text-green-700 text-xs">
            Based on your profile (age {currentAge})
          </span>
        )}
      </div>
      {body()}
    </div>
  )
}
