import React, { useMemo } from "react"
import InfoTooltip from "@components/ui/Tooltip"
import KpiCard from "@components/ui/KpiCard"
import { RetirementPlan, RetirementProjection } from "types/independence"
import {
  HIDDEN_VALUE,
  journeyTargetBalance,
} from "@lib/independence/planHelpers"
import {
  RentalIncomeData,
  SetDateOfBirthNotice,
  PlanFindingsCard,
} from "@components/features/independence"
import VerdictBanner from "./VerdictBanner"
import JourneyTargetHint from "./JourneyTargetHint"
import LifestyleSummary from "./LifestyleSummary"
import { usePlanExpenses } from "./usePlanExpenses"
import { useExpenseCategories } from "./useExpenseCategories"
import { useLifestyleCatalog } from "./useLifestyleCatalog"
import { buildLifestyleSummary } from "@lib/independence/lifestyleSummary"
import {
  applyRealReturn,
  scenarioPlanFigures,
} from "@components/features/independence/scenario/scenarioToPayload"
import { isStreamInflationIndexed } from "@lib/independence/valueBasis"
import type { ScenarioState } from "@components/features/independence/scenario/types"
import { formatKnown, formatPercent } from "@lib/formatters"
import { addKnown, lessKnown, timesKnown } from "@lib/known"
import { usePrivacyMode } from "@hooks/usePrivacyMode"
import { useIndependencePlans } from "@hooks/useIndependencePlans"
import {
  DEFAULT_WITHDRAWAL_ORDER,
  withdrawalOrderLabel,
} from "@lib/independence/withdrawalOrder"

interface DetailsTabContentProps {
  plan: RetirementPlan
  /** Active slider-driven scenario. */
  scenario: ScenarioState
  projection: RetirementProjection | null
  rentalIncome: RentalIncomeData | undefined
  effectiveCurrency: string
  planCurrency: string
  onEditDetails: () => void
  // Headline outcome figures (Spendable at Independence) shown on Summary.
  /** Null when not known: something held has no value. */
  liquidAssets: number | null
  blendedReturnRate: number | null
  currentAge: number | undefined
  /** Undefined when the owner has not set one. */
  retirementAge: number | undefined
  effectiveFxRate: number
  /** Null when not known: a policy in it could not be projected. */
  excludedPensionFV: number | null
  includedPensionFvDifferential: number | null
  /** Which policy could not be projected, and why. */
  pensionNotProjected: string | undefined
  /** The plan is someone else's: its owner's settings are not the reader's to fill in. */
  isSharedPlan?: boolean
}

export default function DetailsTabContent({
  plan,
  scenario,
  projection,
  rentalIncome,
  effectiveCurrency,
  planCurrency,
  onEditDetails,
  liquidAssets,
  blendedReturnRate,
  currentAge,
  retirementAge,
  effectiveFxRate,
  excludedPensionFV,
  includedPensionFvDifferential,
  pensionNotProjected,
  isSharedPlan = false,
}: DetailsTabContentProps): React.ReactElement {
  const { hideValues } = usePrivacyMode()
  const { plans: journeys } = useIndependencePlans()
  const journeyTarget = journeyTargetBalance(plan, journeys)
  const { expenses, isLoading: expensesLoading } = usePlanExpenses(plan.id)
  const { labels } = useExpenseCategories()
  const { catalog } = useLifestyleCatalog(planCurrency)
  const lifestyle = useMemo(
    () =>
      buildLifestyleSummary({
        expenses,
        projection,
        labels,
        catalog,
      }),
    [expenses, projection, labels, catalog],
  )

  // Pull effective values from the unified scenario state. realReturn is
  // distributed across cash + equity rates via applyRealReturn.
  const rates = applyRealReturn(scenario, plan)
  const figures = scenarioPlanFigures(scenario, plan)
  const effectiveTarget = plan.targetBalance
  const effectiveEquityReturn = rates.equityReturnRate
  const effectiveCashReturn = rates.cashReturnRate
  const effectiveHousingReturn = rates.housingReturnRate

  // Display values - always use backend planInputs (already FX-converted)
  const planInputs = projection?.planInputs
  const detailsCurrency = projection?.currency || planCurrency
  const displayExpenses = planInputs?.monthlyExpenses ?? figures.monthlyExpenses
  const displayPension = planInputs?.pensionMonthly ?? figures.pensionMonthly
  const displaySocialSecurity =
    planInputs?.socialSecurityMonthly ?? figures.socialSecurityMonthly
  const displayOtherIncome =
    planInputs?.otherIncomeMonthly ?? figures.otherIncomeMonthly
  const displayRentalIncome =
    planInputs?.rentalIncomeMonthly ??
    rentalIncome?.totalMonthlyInPlanCurrency ??
    0
  const displayTarget = planInputs?.targetBalance ?? effectiveTarget ?? 0

  // Net monthly need: expenses minus all guaranteed income sources.
  const displayNetMonthlyNeed = Math.max(
    0,
    displayExpenses -
      displayPension -
      displaySocialSecurity -
      displayOtherIncome -
      displayRentalIncome,
  )

  // Backend-driven: is the pension stream inflation-indexed? When false (the
  // common case for employer pensions) we flag the figure as fixed nominal so
  // users don't misread it as today's value.
  const pensionIndexed = isStreamInflationIndexed(
    projection?.valueBasis,
    "pension",
  )

  // --- Tile 1: Projected funds at retirement ---
  // Logic mirrors SpendableAtIndependenceCard.
  const fundsTileValue = ((): number | null => {
    // Today's assets are no answer to what a projection would come to.
    if (!projection) return null
    const atRetirement =
      projection.preRetirementAccumulation?.liquidAssetsAtRetirement
    return atRetirement
      ? lessKnown(atRetirement, timesKnown(excludedPensionFV, effectiveFxRate))
      : timesKnown(
          addKnown(liquidAssets, includedPensionFvDifferential),
          effectiveFxRate,
        )
  })()

  const fundsSub = ((): string | undefined => {
    if (currentAge == null) return undefined
    if (retirementAge === undefined) return "at independence · age not set"
    const years = retirementAge - currentAge
    return `at independence · age ${retirementAge}, ${years > 0 ? `${years}yr` : "now"}`
  })()

  // --- Tile 2: Sustainable spending ---
  const sustainableTileValue = projection?.sustainableMonthlyExpense
  const spendAdjustment = projection?.expenseAdjustment

  let spendChip: string | undefined
  let spendChipTone: "positive" | "negative" | "default" = "default"
  if (!hideValues && spendAdjustment != null) {
    if (spendAdjustment >= 0) {
      spendChip = "room to increase"
      spendChipTone = "positive"
    } else {
      spendChip = `−${effectiveCurrency}${Math.round(Math.abs(spendAdjustment)).toLocaleString()}/mo vs plan`
      spendChipTone = "negative"
    }
  }

  // The headline is the from-independence reading (working years spent as
  // planned). The backend sends a from-today figure only when it differs, so
  // that is the one time the headline needs a label (svc-retire#274).
  const spendSubParts: string[] = []
  if (!hideValues && projection?.sustainableFromToday != null) {
    spendSubParts.push(
      "from independence",
      `or ${effectiveCurrency}${Math.round(projection.sustainableFromToday).toLocaleString()}/mo from today`,
    )
  }
  if (
    !hideValues &&
    projection?.sustainableWithLiquidation != null &&
    projection.sustainableWithLiquidation !== sustainableTileValue
  ) {
    spendSubParts.push(
      `or ${effectiveCurrency}${Math.round(projection.sustainableWithLiquidation).toLocaleString()}/mo with disposal`,
    )
  }
  const spendSub = spendSubParts.length ? spendSubParts.join(" · ") : undefined

  // Only worth showing once the projection actually carries a wrapper-pool
  // balance somewhere in the run — otherwise the order is a no-op setting
  // with nothing to explain (svc-retire #153 scope item 1).
  const hasWrapperPoolValues =
    projection?.yearlyProjections?.some(
      (y) => y.taxDeferredValue != null || y.taxFreeValue != null,
    ) ?? false

  return (
    <div className="space-y-6">
      {/* Verdict Banner — top-priority finding promoted full-width */}
      {currentAge != null &&
        projection?.findings &&
        projection.findings.length > 0 && (
          <VerdictBanner finding={projection.findings[0]} />
        )}

      {/* Tile row (or DOB notice when age is unknown) */}
      {currentAge == null && !isSharedPlan ? (
        <SetDateOfBirthNotice />
      ) : (
        <div className="bg-white rounded-xl shadow-md p-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            <KpiCard
              label="Projected funds at retirement"
              value={
                hideValues
                  ? HIDDEN_VALUE
                  : formatKnown(
                      fundsTileValue,
                      (funds) =>
                        `${effectiveCurrency}${Math.round(funds).toLocaleString()}`,
                    )
              }
              sub={(fundsTileValue === null && pensionNotProjected) || fundsSub}
              tone="default"
            />
            {sustainableTileValue != null && (
              <KpiCard
                label="Sustainable spending"
                value={
                  hideValues
                    ? HIDDEN_VALUE
                    : `${effectiveCurrency}${Math.round(sustainableTileValue).toLocaleString()}`
                }
                tone="positive"
                chip={hideValues ? undefined : spendChip}
                chipTone={spendChipTone}
                sub={spendSub}
              />
            )}
            <KpiCard
              label="Net monthly need"
              value={
                hideValues
                  ? HIDDEN_VALUE
                  : `${detailsCurrency}${Math.round(displayNetMonthlyNeed).toLocaleString()}`
              }
              tone="default"
              sub="expenses − guaranteed income"
            />
          </div>
        </div>
      )}

      {/* The "Sustainable spending" tile above says how much. This says what
          it buys — the same backend figure, spread across the categories the
          user actually described. */}
      {(lifestyle || expensesLoading) && (
        <LifestyleSummary
          model={lifestyle}
          currencySymbol={effectiveCurrency}
          hideValues={hideValues}
          isLoading={expensesLoading && !lifestyle}
        />
      )}

      {/* Two-column: inputs-only Plan Details | Plan Insights (findings) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Plan Details — inputs only; Net Monthly Need moved to tile row */}
        <div className="bg-white rounded-xl shadow-md p-6">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-lg font-semibold text-gray-900">
              {"Plan Details"}
            </h2>
            <button
              onClick={onEditDetails}
              className="text-sm text-independence-700 hover:text-independence-800"
            >
              <i className="fas fa-edit mr-1"></i>
              Edit
            </button>
          </div>
          <div className="space-y-3">
            <div className="flex justify-between">
              <InfoTooltip
                text={
                  "Your total expected monthly spending after reaching independence, including housing, food, healthcare, and other regular costs."
                }
              >
                <span className="text-gray-500">{"Monthly Expenses"}</span>
              </InfoTooltip>
              <span
                className={`font-medium ${hideValues ? "text-gray-500" : ""}`}
              >
                {hideValues
                  ? HIDDEN_VALUE
                  : `${detailsCurrency}${Math.round(displayExpenses).toLocaleString()}`}
              </span>
            </div>
            <div>
              <div className="flex justify-between">
                <span className="text-gray-500">{"Pension"}</span>
                <span
                  className={`font-medium ${hideValues ? "text-gray-500" : ""}`}
                >
                  {hideValues
                    ? HIDDEN_VALUE
                    : `${detailsCurrency}${Math.round(displayPension).toLocaleString()}`}
                </span>
              </div>
              {pensionIndexed === false && displayPension > 0 && (
                <p className="text-xs text-amber-700 mt-0.5">
                  This amount stays the same every year, so it buys less over
                  time as prices rise.
                </p>
              )}
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">{"Government Benefits"}</span>
              <span
                className={`font-medium ${hideValues ? "text-gray-500" : ""}`}
              >
                {hideValues
                  ? HIDDEN_VALUE
                  : `${detailsCurrency}${Math.round(displaySocialSecurity).toLocaleString()}`}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">{"Other Income"}</span>
              <span
                className={`font-medium ${hideValues ? "text-gray-500" : ""}`}
              >
                {hideValues
                  ? HIDDEN_VALUE
                  : `${detailsCurrency}${Math.round(displayOtherIncome).toLocaleString()}`}
              </span>
            </div>
            {displayRentalIncome > 0 && (
              <div className="flex justify-between">
                <InfoTooltip text="Net rental income from properties (after all expenses). Stops if property is liquidated.">
                  <span className="text-gray-500">
                    <i className="fas fa-home text-xs mr-1"></i>
                    Property Rental
                  </span>
                </InfoTooltip>
                <span
                  className={`font-medium ${hideValues ? "text-gray-500" : "text-green-700"}`}
                >
                  {hideValues
                    ? HIDDEN_VALUE
                    : `${detailsCurrency}${Math.round(displayRentalIncome).toLocaleString()}`}
                </span>
              </div>
            )}
            <hr />
            <div className="flex justify-between">
              <InfoTooltip
                text={
                  "Expected yearly increase in living costs. Your expenses will grow by this rate each year."
                }
              >
                <span className="text-gray-500">{"Inflation"}</span>
              </InfoTooltip>
              <span className="font-medium">
                {(figures.inflationRate * 100).toFixed(1)}%
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Return Rates</span>
              <span className="font-medium text-blue-600">
                E:{(effectiveEquityReturn * 100).toFixed(0)}% C:
                {(effectiveCashReturn * 100).toFixed(0)}% H:
                {(effectiveHousingReturn * 100).toFixed(0)}%
              </span>
            </div>
            <div className="flex justify-between">
              <InfoTooltip
                text={
                  "Allocation-weighted return across your cash and equity mix, net of fees — the single rate that drives portfolio growth."
                }
              >
                <span className="text-gray-500">Blended Return Rate</span>
              </InfoTooltip>
              <span className="font-medium text-blue-600">
                {formatKnown(blendedReturnRate, (rate) =>
                  formatPercent(rate, 1),
                )}
              </span>
            </div>
            {effectiveTarget && effectiveTarget > 0 && (
              <div className="flex justify-between">
                <InfoTooltip
                  text={
                    "The amount you want to have left at the end of your planning period, for a legacy or safety buffer."
                  }
                >
                  <span className="text-gray-500">{"Target Balance"}</span>
                </InfoTooltip>
                <span
                  className={`font-medium ${hideValues ? "text-gray-500" : ""}`}
                >
                  {hideValues
                    ? HIDDEN_VALUE
                    : `${detailsCurrency}${Math.round(displayTarget).toLocaleString()}`}
                </span>
              </div>
            )}
            {journeyTarget != null && (
              // journeyTarget is in the PLAN currency (svc-retire#282), not
              // detailsCurrency (the FX-converted display currency) —
              // labelling it with plan.expensesCurrency, not detailsCurrency,
              // is what keeps this honest (OCR #4113948860).
              <JourneyTargetHint
                amount={journeyTarget}
                currency={plan.expensesCurrency}
                hideValues={hideValues}
              />
            )}
            {hasWrapperPoolValues && projection && (
              <div className="flex justify-between">
                <InfoTooltip
                  text={
                    "Liquid savings are always spent first. This is the order your tax-deferred (401(k)/IRA) and tax-free (Roth/ISA) pools are drawn down once liquid runs short."
                  }
                >
                  <span className="text-gray-500">{"Withdrawal order"}</span>
                </InfoTooltip>
                <span className="font-medium">
                  {withdrawalOrderLabel(
                    projection.withdrawalOrder ?? DEFAULT_WITHDRAWAL_ORDER,
                  )}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Plan Insights — first finding excluded (promoted to VerdictBanner) */}
        {currentAge != null && (
          <PlanFindingsCard findings={projection?.findings} excludeFirst />
        )}
      </div>
    </div>
  )
}
