import { useState, useEffect } from "react"
import type { PensionProjection } from "@lib/independence/planHelpers"
import { countsBalance } from "@lib/independence/lumpSum"
import { monthlyPremium } from "@lib/independence/policyAssumptions"
import { toErrorMessage } from "@lib/formatters"
import { projectLumpSum } from "@utils/api/client/independence"
import type { PrivateAssetConfig } from "types/beancounter"

interface LumpSumAssetConfig {
  assetId: string
  payoutAge?: number
  expectedReturnRate?: number
  monthlyContribution?: number
  contributionFrequency?: PrivateAssetConfig["contributionFrequency"]
  rentalCurrency?: string
}

export interface LumpSumAsset {
  config: LumpSumAssetConfig
  assetName: string
  currentValue: number
  category: string
}

export interface UseIndependencePlanProjectionsResult {
  pensionProjections: PensionProjection[]
}

/**
 * `inflationRate` and `retirementAge` are those the plan shown was projected
 * with; nothing is projected before they are known.
 */
export function useIndependencePlanProjections(
  lumpSumAssets: LumpSumAsset[],
  currentAge: number | undefined,
  planCurrency: string,
  inflationRate: number | undefined,
  retirementAge: number | undefined,
): UseIndependencePlanProjectionsResult {
  const [pensionProjections, setPensionProjections] = useState<
    PensionProjection[]
  >([])

  useEffect(() => {
    const project = async ({
      config,
      assetName,
      currentValue,
      category,
    }: LumpSumAsset): Promise<PensionProjection[]> => {
      const { payoutAge, expectedReturnRate } = config
      if (
        currentAge === undefined ||
        inflationRate === undefined ||
        payoutAge == null ||
        expectedReturnRate == null
      ) {
        return []
      }

      const policy = {
        assetId: config.assetId,
        assetName,
        currentValue,
        payoutAge,
        currency: config.rentalCurrency || planCurrency,
        category,
      }
      if (currentAge >= payoutAge) {
        return [{ ...policy, projectedValue: currentValue }]
      }

      try {
        const payout = await projectLumpSum({
          monthlyContribution: monthlyPremium(
            config.monthlyContribution,
            config.contributionFrequency,
          ),
          expectedReturnRate,
          currentAge,
          payoutAge,
          inflationRate,
          retirementAge,
          startingBalance: currentValue,
        })
        const grownCurrentValue = countsBalance(payout, currentValue)
          ? 0
          : currentValue *
            Math.pow(1 + expectedReturnRate, payoutAge - currentAge)
        return [
          {
            ...policy,
            projectedValue: grownCurrentValue + payout.projectedPayout,
          },
        ]
      } catch (err) {
        return [
          {
            ...policy,
            projectedValue: null,
            notProjected: toErrorMessage(err),
          },
        ]
      }
    }

    let isCurrent = true
    void Promise.all(lumpSumAssets.map(project)).then((projections) => {
      if (isCurrent) setPensionProjections(projections.flat())
    })
    return () => {
      isCurrent = false
    }
  }, [lumpSumAssets, currentAge, planCurrency, inflationRate, retirementAge])

  return { pensionProjections }
}
