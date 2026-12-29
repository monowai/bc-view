import React from "react"
import { RetirementProjection } from "types/independence"
import { FiMetrics } from "@components/features/independence"
import type { StrategyView } from "./strategyView"

interface AssetsTabContentProps {
  projection: RetirementProjection | null
  currentAge: number | undefined
  /** Undefined when the owner has not set one. */
  retirementAge: number | undefined
  effectiveCurrency: string
  fireDataReady: boolean
  /** Page-level strategy view — drives FiMetrics section visibility. */
  view: StrategyView
}

/**
 * Metrics tab (formerly "My Assets"): hosts the Retirement Strategies panel
 * and the Sustainable Spending card. Asset-category breakdown moved to the
 * My Plan tab.
 */
export default function AssetsTabContent({
  projection,
  currentAge,
  retirementAge,
  effectiveCurrency,
  fireDataReady,
  view,
}: AssetsTabContentProps): React.ReactElement {
  const inputs = projection?.planInputs
  return (
    <div className="space-y-6">
      {fireDataReady && projection?.fiMetrics && (
        <FiMetrics
          liquidAssets={projection.liquidAssets}
          currency={effectiveCurrency}
          workingIncomeMonthly={inputs?.workingIncomeMonthly}
          monthlyInvestment={inputs?.monthlyContribution}
          realReturnRate={
            inputs && inputs.blendedReturnRate - inputs.inflationRate
          }
          currentAge={currentAge}
          fiAchievementAge={projection.fiAchievementAge}
          retirementAge={retirementAge}
          backendFiMetrics={projection.fiMetrics}
          effectiveStrategy={projection.effectiveStrategy}
          pathToHorizon={projection.pathToHorizon}
          view={view}
        />
      )}
    </div>
  )
}
