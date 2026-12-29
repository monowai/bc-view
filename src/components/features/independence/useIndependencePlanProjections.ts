import { useState, useEffect } from "react"
import type { PensionProjection } from "@lib/independence/planHelpers"
import { monthlyPremium } from "@lib/independence/policyAssumptions"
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
          const { projectedPayout } = await projectLumpSum({
            monthlyContribution: monthlyPremium(
              config.monthlyContribution,
              config.contributionFrequency,
            ),
            expectedReturnRate: config.expectedReturnRate,
            currentAge,
            payoutAge: config.payoutAge,
            inflationRate,
            retirementAge,
          })

          const yearsToMaturity = config.payoutAge - currentAge
          const grownCurrentValue =
            currentValue *
            Math.pow(1 + config.expectedReturnRate, yearsToMaturity)
          projections.push({
            assetId: config.assetId,
            assetName,
            currentValue,
            projectedValue: grownCurrentValue + projectedPayout,
            payoutAge: config.payoutAge,
            currency: config.rentalCurrency || planCurrency,
            category,
          })
        } catch (err) {
          console.error(
            `Failed to fetch projection for ${config.assetId}:`,
            err,
          )
          // Fallback to current value on error
          projections.push({
            assetId: config.assetId,
            assetName,
            currentValue,
            projectedValue: currentValue,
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
