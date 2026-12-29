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
    const fetchPensionProjections = async (): Promise<void> => {
      if (
        !lumpSumAssets.length ||
        currentAge === undefined ||
        inflationRate === undefined
      ) {
        setPensionProjections([])
        return
      }

      const projections: PensionProjection[] = []

      for (const asset of lumpSumAssets) {
        const { config, assetName, currentValue, category } = asset

        if (config.payoutAge == null || config.expectedReturnRate == null) {
          continue
        }

        if (currentAge >= config.payoutAge) {
          projections.push({
            assetId: config.assetId,
            assetName,
            currentValue,
            projectedValue: currentValue,
            payoutAge: config.payoutAge,
            currency: config.rentalCurrency || planCurrency,
            category,
          })
          continue
        }

        try {
          const payout = await projectLumpSum({
            monthlyContribution: monthlyPremium(
              config.monthlyContribution,
              config.contributionFrequency,
            ),
            expectedReturnRate: config.expectedReturnRate,
            currentAge,
            payoutAge: config.payoutAge,
            inflationRate,
            retirementAge,
            startingBalance: currentValue,
          })

          const grownCurrentValue = countsBalance(payout, currentValue)
            ? 0
            : currentValue *
              Math.pow(
                1 + config.expectedReturnRate,
                config.payoutAge - currentAge,
              )
          projections.push({
            assetId: config.assetId,
            assetName,
            currentValue,
            projectedValue: grownCurrentValue + payout.projectedPayout,
            payoutAge: config.payoutAge,
            currency: config.rentalCurrency || planCurrency,
            category,
          })
        } catch (err) {
          projections.push({
            assetId: config.assetId,
            assetName,
            currentValue,
            projectedValue: null,
            notProjected: toErrorMessage(err),
            payoutAge: config.payoutAge,
            currency: config.rentalCurrency || planCurrency,
            category,
          })
        }
      }

      setPensionProjections(projections)
    }

    fetchPensionProjections()
  }, [lumpSumAssets, currentAge, planCurrency, inflationRate, retirementAge])

  return { pensionProjections }
}
