import React from "react"
import { withPageAuthRequired } from "@auth0/nextjs-auth0/client"
import Head from "next/head"
import { useRouter } from "next/router"
import useSwr from "swr"
import { simpleFetcher } from "@utils/api/fetchHelper"
import Alert from "@components/ui/Alert"
import Spinner from "@components/ui/Spinner"
import WizardContainer from "@components/features/independence/WizardContainer"
import { toPercent } from "@lib/independence/conversions"
import {
  AssetDisposal,
  PlanWithExpensesResponse,
  WizardFormData,
  ManualAssets,
  LifeEvent,
} from "types/independence"
import {
  parseExcludedPortfolioIds,
  parseExcludedRentalAssetIds,
} from "@lib/independence/planHelpers"
import { stepIdForSlug } from "@lib/independence/stepConfig"
import { resolveReturnTo, returnToLabel } from "@lib/independence/editPhase"
import Link from "next/link"
import { planDetailsKey } from "@utils/api/client/independence"

function EditPlanWizard(): React.ReactElement {
  const router = useRouter()
  const { planId, step } = router.query
  // The page had no way out of its own: only the form's Cancel, which reads as
  // discarding work rather than as leaving. The link names its destination so
  // it is obvious this is a detour with a way home.
  const returnTo = resolveReturnTo(router.query?.returnTo)
  // `?step=expenses` opens the wizard where the caller was looking — the
  // Summary tab's per-phase spend board links straight to Expenses. Unknown
  // tokens resolve to undefined and the wizard opens at step 1 as before.
  const initialStep = stepIdForSlug(typeof step === "string" ? step : undefined)

  // Fetch plan with retirement expenses
  const { data, error, isLoading } = useSwr<PlanWithExpensesResponse>(
    planId ? planDetailsKey(String(planId)) : null,
    planId ? simpleFetcher(planDetailsKey(String(planId))) : null,
    {
      // Always fetch fresh data when editing - avoid stale cache issues
      revalidateOnMount: true,
      dedupingInterval: 0,
    },
  )

  if (!planId || isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 py-8">
        <div className="container mx-auto px-4">
          <div className="text-center py-12">
            <Spinner size="3xl" className="text-independence-700" />
            <p className="mt-4 text-gray-500">Loading plan...</p>
          </div>
        </div>
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-gray-50 py-8">
        <div className="container mx-auto px-4">
          <Alert>Failed to load plan. Please try again.</Alert>
        </div>
      </div>
    )
  }

  // Transform backend data to form format
  // Working-phase data is now managed via work scenarios, not the plan wizard
  const plan = data.plan
  const expenses = data.expenses || []

  // Parse manualAssets from JSON string if needed
  const parseManualAssets = (): ManualAssets => {
    const defaultAssets: ManualAssets = {
      CASH: 0,
      EQUITY: 0,
      ETF: 0,
      MUTUAL_FUND: 0,
      RE: 0,
    }
    if (!plan.manualAssets) return defaultAssets
    // If it's already an object, use it; otherwise parse JSON string
    if (typeof plan.manualAssets === "object") {
      return { ...defaultAssets, ...plan.manualAssets }
    }
    try {
      const parsed = JSON.parse(plan.manualAssets as unknown as string)
      return { ...defaultAssets, ...parsed }
    } catch {
      return defaultAssets
    }
  }

  // Parse lifeEvents from JSON string if needed
  const parseLifeEvents = (): LifeEvent[] => {
    if (!plan.lifeEvents) return []
    // If it's already an array, use it; otherwise parse JSON string
    if (Array.isArray(plan.lifeEvents)) {
      return plan.lifeEvents
    }
    try {
      return JSON.parse(plan.lifeEvents)
    } catch {
      return []
    }
  }

  // Parse assetDisposals from JSON string (same contract as lifeEvents).
  const parseAssetDisposalsForForm = (): AssetDisposal[] => {
    if (!plan.assetDisposals) return []
    if (Array.isArray(plan.assetDisposals)) {
      return plan.assetDisposals
    }
    try {
      return JSON.parse(plan.assetDisposals)
    } catch {
      return []
    }
  }

  const initialData: Partial<WizardFormData> = {
    planName: plan.name,
    expensesCurrency: plan.expensesCurrency || "NZD",
    country: plan.country ?? "",
    narrative: plan.narrative ?? "",
    primaryStrategy: plan.primaryStrategy ?? "",
    headlineMetric: plan.headlineMetric ?? "",
    // No fallback — the selector is the only source of a value. A legacy
    // plan with no wrapper pool (selector never shown) and no stored order
    // stays undefined here, so buildWizardPlanRequest omits the key rather
    // than materializing the engine default on every save.
    withdrawalOrder: plan.withdrawalOrder,
    pensionMonthly: plan.pensionMonthly || 0,
    socialSecurityMonthly: plan.socialSecurityMonthly || 0,
    benefitsStartAge: plan.benefitsStartAge,
    otherIncomeMonthly: plan.otherIncomeMonthly || 0,
    // Retirement expenses
    expenses: expenses.map((e) => ({
      categoryLabelId: e.categoryLabelId,
      categoryName: e.categoryName,
      monthlyAmount: e.monthlyAmount,
      dueDay: e.dueDay,
    })),
    targetBalance: plan.targetBalance,
    // An existing stage shows what it is actually doing. Defaulting a legacy
    // row (no flag stored) to `true` would claim it inherits when svc-retire
    // is still running its own rates — false is the state those rows are in.
    assumptionsInherited: plan.assumptionsInherited ?? false,
    cashReturnRate: toPercent(plan.cashReturnRate, 0.03),
    equityReturnRate: toPercent(plan.equityReturnRate, 0.08),
    housingReturnRate: toPercent(plan.housingReturnRate, 0.04),
    inflationRate: toPercent(plan.inflationRate, 0.025),
    cashAllocation: toPercent(plan.cashAllocation, 0.2),
    equityAllocation: toPercent(plan.equityAllocation, 0.8),
    housingAllocation: toPercent(plan.housingAllocation, 0.0),
    selectedPortfolioIds: [],
    excludedPortfolioIds: parseExcludedPortfolioIds(plan.excludedPortfolioIds),
    excludedRentalAssetIds: parseExcludedRentalAssetIds(
      plan.excludedRentalAssetIds,
    ),
    manualAssets: parseManualAssets(),
    lifeEvents: parseLifeEvents(),
    assetDisposals: parseAssetDisposalsForForm(),
  }

  return (
    <>
      <Head>
        <title>Edit {plan.name} | Beancounter</title>
      </Head>

      <div className="min-h-screen bg-gray-50 py-8">
        <div className="container mx-auto px-4">
          <div className="mb-8">
            <Link
              href={returnTo}
              className="inline-flex items-center text-sm font-medium text-independence-700 transition-colors duration-150 hover:text-independence-800 motion-reduce:transition-none"
            >
              <i aria-hidden="true" className="fas fa-arrow-left mr-2" />
              {returnToLabel(returnTo)}
            </Link>
            <h1 className="mt-3 text-3xl font-bold text-gray-900">
              Edit {plan.name}
            </h1>
          </div>

          <WizardContainer
            key={`${planId}-${plan.updatedDate}`}
            planId={planId as string}
            initialData={initialData}
            plan={plan}
            initialStep={initialStep}
          />
        </div>
      </div>
    </>
  )
}

export default withPageAuthRequired(EditPlanWizard)
