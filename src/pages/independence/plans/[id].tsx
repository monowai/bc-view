import React, { useState, useMemo, useEffect, useRef } from "react"
import { withPageAuthRequired } from "@auth0/nextjs-auth0/client"
import Head from "next/head"
import Link from "next/link"
import { useRouter } from "next/router"
import { editPhaseHref } from "@lib/independence/editPhase"
import { Position } from "types/beancounter"
import {
  serverBreakdownToAllocationSlices,
  slicesTotal,
  transformToAllocationSlices,
} from "@lib/allocation/aggregateHoldings"
import { getReportCategory } from "@lib/categoryMapping"
import { ValueIn } from "@components/features/holdings/GroupByOptions"
import {
  TabId,
  DEFAULT_NON_SPENDABLE_CATEGORIES,
  INCOME_STREAM_CATEGORIES,
  useUnifiedProjection,
  RentalIncomeData,
  SaveScenarioDialog,
  EditPlanDetailsModal,
  MonteCarloTab,
  PlanViewHeader,
  PlanTabNavigation,
  DetailsTabContent,
  AssetsTabContent,
  AssetsBreakdown,
  PlanFiOverviewTab,
  ScenarioBar,
} from "@components/features/independence"
import { holdsAssets } from "@components/features/independence/useAssetBreakdown"
import { useScenario } from "@components/features/independence/scenario/useScenario"
import type { ScenarioState } from "@components/features/independence/scenario/types"
import {
  applyRealReturn,
  scenarioPlanFigures,
  scenarioToPlanUpdatePayload,
  type PendingPlanExclusions,
} from "@components/features/independence/scenario/scenarioToPayload"
import {
  defaultStrategyView,
  type StrategyView,
} from "@components/features/independence/strategyView"
import { usePrivateAssetConfigs } from "@utils/assets/usePrivateAssetConfigs"
import { usePrivacyMode } from "@hooks/usePrivacyMode"
import { useIndependencePlanData } from "@components/features/independence/useIndependencePlanData"
import { useIndependencePlanCurrency } from "@components/features/independence/useIndependencePlanCurrency"
import { useExcludedAssetIds } from "@hooks/useExcludedAssetIds"
import { useIndependencePlanProjections } from "@components/features/independence/useIndependencePlanProjections"
import { useIndependenceSettings } from "@components/features/independence/useIndependenceSettings"
import useSwr from "swr"
import PropertySaleChoice, {
  PlanHomeNote,
  StagePropertyChoice,
} from "@components/features/independence/PropertySaleChoice"
import { usePlanPropertyChoice } from "@components/features/independence/usePlanPropertyChoice"
import { simpleFetcher } from "@utils/api/fetchHelper"
import type { PlansResponse } from "types/independence"
import type { LumpSumAsset } from "@components/features/independence/useIndependencePlanProjections"
import PlanWarnings from "@components/features/independence/PlanWarnings"
import {
  blendedReturn,
  DEFAULT_EXPECTED_RETURN,
} from "@lib/independence/blendedReturn"
import { mergeLeftOut } from "@lib/leftOut"
import Alert from "@components/ui/Alert"
import ProjectionFailure from "@components/features/independence/ProjectionFailure"
import Spinner from "@components/ui/Spinner"
import {
  parseManualAssets,
  hasManualAssets,
  manualAssetsToSlices,
  pensionPayoutTotals,
} from "@lib/independence/planHelpers"
import { buildCpfSubAccountRows } from "@lib/independence/cpfSubAccountTags"
import { planRetirementAge, resolveDisplayAges } from "@lib/independence/age"
import {
  copyPlan,
  exportPlan,
  plansKey,
  transferPlan,
  updatePlan,
} from "@utils/api/client/independence"
import dynamic from "next/dynamic"
import ChartPlaceholder from "@components/ui/ChartPlaceholder"

const TimelineTabContent = dynamic(
  () => import("@components/features/independence/TimelineTabContent"),
  { ssr: false, loading: () => <ChartPlaceholder heightClass="h-96" /> },
)
const IndependenceReportContainer = dynamic(
  () =>
    import("@components/features/independence/report/IndependenceReportContainer"),
  { ssr: false, loading: () => <ChartPlaceholder heightClass="h-96" /> },
)

function PlanView(): React.ReactElement {
  const router = useRouter()
  const { id } = router.query
  // `?view=report` swaps the tabbed UI for the printable Independence
  // analysis report, fed the same projection this page computed.
  const viewParam = Array.isArray(router.query.view)
    ? router.query.view[0]
    : router.query.view
  const isReportView = viewParam === "report"
  const { hideValues } = usePrivacyMode()
  const { settings: independenceSettings } = useIndependenceSettings()
  const hasAutoSelected = useRef(false)
  const hasCategoriesInitialized = useRef(false)
  // Land on "Where you stand" — the question someone opens a stage to answer.
  const [activeTab, setActiveTab] = useState<TabId>("standing")
  // The stress test lives in a disclosure inside "Your path". "Full stress
  // test →" used to switch section and leave the disclosure shut, so the
  // control appeared to do nothing.
  const [stressOpen, setStressOpen] = useState(false)
  const [selectedPortfolioIds, setSelectedPortfolioIds] = useState<string[]>([])
  const [spendableCategories, setSpendableCategories] = useState<string[]>([])

  // Save dialog state
  const [showSaveDialog, setShowSaveDialog] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  // Edit details modal state
  const [showEditDetailsModal, setShowEditDetailsModal] = useState(false)
  // Version counter to force modal re-initialization after save
  const [planVersion, setPlanVersion] = useState(0)

  // Pull the sharedPlanIds set so we can detect when this plan belongs to
  // someone else (accepted resource share). Shared plans route the
  // projection through svc-retire's M2M / ?systemUserId path so the
  // viewer's own holdings don't pollute the result.
  const { data: plansData } = useSwr<PlansResponse>(
    plansKey,
    simpleFetcher(plansKey),
    {
      revalidateOnFocus: false,
      dedupingInterval: 60000,
    },
  )
  // True once plansData has resolved — until then we can't tell whether
  // the plan is owned or shared, and firing the projection prematurely
  // sends a viewer-scoped payload that pollutes svc-retire's response.
  // On a hard refresh of a shared plan that meant the first render
  // would briefly show the viewer's data before plansData arrived.
  const isSharedPlanResolved = plansData?.data != null
  const isSharedPlan = useMemo(() => {
    const idStr = Array.isArray(id) ? id[0] : id
    if (!idStr) return false
    return (plansData?.sharedPlanIds ?? []).includes(idStr)
  }, [plansData, id])
  // The reader's settings, where they are the plan owner's too.
  const ownSettings =
    isSharedPlanResolved && !isSharedPlan ? independenceSettings : undefined
  // Owner's SystemUser.id from the shared plan row. Drives the owner-
  // scoped portfolio filter on the holdings SWR — when set, the
  // Assets-by-Category panel renders the plan owner's categories (via
  // accepted portfolio shares), not the viewer's. Null until the
  // backfill on svc-retire has populated `plan.systemUserId`.
  const sharedPlanOwnerSystemUserId = useMemo(() => {
    if (!isSharedPlan) return undefined
    const idStr = Array.isArray(id) ? id[0] : id
    const match = plansData?.data?.find((p) => p.id === idStr)
    return match?.systemUserId ?? undefined
  }, [isSharedPlan, plansData, id])

  // Data-fetching hooks
  const {
    plan,
    planError,
    isClientPlan,
    portfoliosData,
    holdingsData,
    refreshHoldings,
    isRefreshingHoldings,
    availableCurrencies,
    mutatePlan,
  } = useIndependencePlanData(id, sharedPlanOwnerSystemUserId)

  // Unified scenario state — replaces the old WhatIfAdjustments + ScenarioOverrides
  // split. Drives the projection, Stress Test and Wealth-tab card.
  const {
    scenario,
    setScenario,
    reset: resetScenario,
    isDirty: scenarioIsDirty,
  } = useScenario(plan, ownSettings)

  // Strategy view dropdown — seeded from the projection's effective strategy
  // once it arrives. Drives the ScenarioBar headline gauge order and the
  // FiMetrics section visibility on the Metrics tab.
  const [strategyView, setStrategyView] = useState<StrategyView | null>(null)

  // Pending exclusion + withdrawal-order edits from EditPlanDetailsModal.
  // Neither is part of ScenarioState (they're plan-level filters/settings,
  // not what-if levers), so we hold them here between modal-apply and save.
  const [pendingExclusions, setPendingExclusions] =
    useState<PendingPlanExclusions | null>(null)

  const [isTransferring, setIsTransferring] = useState(false)
  const [transferError, setTransferError] = useState<string | null>(null)

  const planCurrency = plan?.expensesCurrency || "NZD"

  // Fetch rental income from RE asset configs
  const {
    configs: assetConfigs,
    assetNames: assetConfigNames,
    getNetRentalByCurrency,
  } = usePrivateAssetConfigs()

  // CPF sub-account breakdown rows — empty when the user has no CPF policy,
  // so the panel hides for non-Singaporean plans.
  const cpfSubAccountRows = useMemo(
    () => buildCpfSubAccountRows(assetConfigs, assetConfigNames),
    [assetConfigs, assetConfigNames],
  )

  // Group sub-account rows under the category-slice key their CPF parent
  // resolves to via getReportCategory. Lets AssetsBreakdown expand the
  // parent slice (e.g. "Retirement Fund") with indented child rows.
  const cpfSubAccountsByCategoryKey = useMemo<
    Record<string, typeof cpfSubAccountRows>
  >(() => {
    if (cpfSubAccountRows.length === 0) return {}
    if (!holdingsData?.positions) return {}
    const parentIds = new Set(cpfSubAccountRows.map((r) => r.parentAssetId))
    const assetCategoryKey: Record<string, string> = {}
    for (const p of Object.values(holdingsData.positions) as Position[]) {
      if (parentIds.has(p.asset.id)) {
        assetCategoryKey[p.asset.id] = getReportCategory(p.asset)
      }
    }
    const grouped: Record<string, typeof cpfSubAccountRows> = {}
    for (const row of cpfSubAccountRows) {
      const key = assetCategoryKey[row.parentAssetId]
      if (!key) continue
      if (!grouped[key]) grouped[key] = []
      grouped[key].push(row)
    }
    return grouped
  }, [cpfSubAccountRows, holdingsData])

  // Resolve asset IDs belonging to excluded portfolios (for rental income filtering)
  const excludedAssetIds = useExcludedAssetIds(
    plan?.excludedPortfolioIds,
    portfoliosData?.data,
  )

  // Display currency conversion
  const {
    displayCurrency,
    setDisplayCurrency,
    effectiveCurrency,
    effectiveFxRate,
  } = useIndependencePlanCurrency(planCurrency)

  // Get rental income by currency, filtering out assets from excluded portfolios
  const monthlyNetByCurrency = useMemo(() => {
    if (!assetConfigs || assetConfigs.length === 0) return {}
    return getNetRentalByCurrency(excludedAssetIds)
  }, [assetConfigs, getNetRentalByCurrency, excludedAssetIds])

  // Build rental income data for projections (backend fetches and converts from svc-data)
  // We no longer do FX conversion here - backend handles it
  const rentalIncome = useMemo((): RentalIncomeData | undefined => {
    if (Object.keys(monthlyNetByCurrency).length === 0) return undefined
    // Sum values without FX conversion (backend will fetch the correct values)
    const total = Object.values(monthlyNetByCurrency).reduce(
      (sum, val) => sum + val,
      0,
    )
    return {
      monthlyNetByCurrency,
      totalMonthlyInPlanCurrency: total, // Approximate - backend fetches accurate converted values
    }
  }, [monthlyNetByCurrency])

  // Effective plan values: the slider-driven scenario takes precedence over
  // the saved plan. Used by tabs that need a per-field view of the active
  // scenario (e.g. DetailsTabContent reading monthlyExpenses).
  const effectivePlanValues = useMemo(() => {
    if (!plan) return null
    const rates = applyRealReturn(scenario, plan)
    return {
      ...scenarioPlanFigures(scenario, plan),
      cashReturnRate: rates.cashReturnRate,
      equityReturnRate: rates.equityReturnRate,
      housingReturnRate: rates.housingReturnRate,
      targetBalance: plan.targetBalance,
      cashAllocation: plan.cashAllocation,
      equityAllocation: plan.equityAllocation,
      housingAllocation: plan.housingAllocation,
    }
  }, [plan, scenario])

  // Check if asset allocation sums to 100% (allowing 1% tolerance for rounding)
  // Note: allocations are stored as decimals (0.20 = 20%), so we compare against 1.0
  const allocationTotalDecimal = useMemo(() => {
    if (!plan) return 1.0
    return (
      (plan.cashAllocation ?? 0) +
      (plan.equityAllocation ?? 0) +
      (plan.housingAllocation ?? 0)
    )
  }, [plan])
  const allocationTotalPercent = Math.round(allocationTotalDecimal * 100)
  const isAllocationValid = Math.abs(allocationTotalDecimal - 1.0) <= 0.01

  // Filter to only show portfolios with non-zero balance
  const portfolios = useMemo(() => {
    return (portfoliosData?.data || []).filter(
      (p) => p.marketValue && p.marketValue !== 0,
    )
  }, [portfoliosData])

  // Determine if using manual assets (no portfolio holdings but plan has manual assets)
  const usingManualAssets = useMemo(() => {
    const holdingsEmpty =
      !holdingsData?.positions ||
      Object.keys(holdingsData.positions).length === 0
    return holdingsEmpty && hasManualAssets(plan?.manualAssets)
  }, [holdingsData, plan?.manualAssets])

  // Transform holdings into category slices (or use manual assets if no holdings).
  // Income-stream categories (CPF, policy maturities) are surfaced in the
  // "Pays as income" read-only section of AssetsBreakdown rather than the
  // spendable toggles — so we keep them in the slice list and let the
  // display component split them. Filtering them out at the page level was
  // the cause of CPF + POLICY disappearing from Ruby's plan.
  const categorySlices = useMemo(() => {
    if (usingManualAssets) {
      const parsed = parseManualAssets(plan?.manualAssets)
      if (parsed) return manualAssetsToSlices(parsed)
    }
    if (!holdingsData) return []
    return transformToAllocationSlices(
      holdingsData,
      "category",
      ValueIn.PORTFOLIO,
    )
  }, [holdingsData, usingManualAssets, plan?.manualAssets])

  // Auto-select all portfolios when data first loads
  useEffect(() => {
    if (portfolios.length > 0 && !hasAutoSelected.current) {
      const allIds = portfolios.map((p) => p.id)
      setSelectedPortfolioIds(allIds)
      hasAutoSelected.current = true
    }
  }, [portfolios])

  // Initialize spendable categories. Default = everything that is not
  // property-style non-spendable AND not an income-stream category whose
  // balance is already projected as a future income stream (CPF LIFE
  // annuity, policy maturity).
  useEffect(() => {
    if (
      categorySlices.length > 0 &&
      !hasCategoriesInitialized.current &&
      plan
    ) {
      const allCategories = categorySlices.map((s) => s.key)
      const spendable = allCategories.filter(
        (cat) =>
          !DEFAULT_NON_SPENDABLE_CATEGORIES.includes(cat) &&
          !INCOME_STREAM_CATEGORIES.includes(cat),
      )
      setSpendableCategories(spendable)
      hasCategoriesInitialized.current = true
    }
  }, [categorySlices, plan])

  // Calculate total assets from category slices (for local display only)
  // Note: Backend fetches from svc-position with proper FX conversion for projection
  const totalAssets = useMemo(() => {
    return slicesTotal(categorySlices)
  }, [categorySlices])

  // Determine effective spendable categories for asset calculations
  // Before user initialization, use default (all except Property/Real Estate)
  // This ensures projection gets correct assets on first calculation
  const effectiveSpendableCategories = useMemo(() => {
    if (spendableCategories.length > 0) {
      return spendableCategories
    }
    // Before initialization, use default: everything except property-style
    // non-spendable AND income-stream categories (those flow to the
    // projection as scheduled income, not drawable principal).
    return categorySlices
      .map((s) => s.key)
      .filter(
        (cat) =>
          !DEFAULT_NON_SPENDABLE_CATEGORIES.includes(cat) &&
          !INCOME_STREAM_CATEGORIES.includes(cat),
      )
  }, [spendableCategories, categorySlices])

  // Calculate liquid (spendable) assets - only selected categories (for local display)
  // Backend fetches from svc-position with proper FX conversion for projection
  const liquidAssets = useMemo(() => {
    return slicesTotal(
      categorySlices.filter((slice) =>
        effectiveSpendableCategories.includes(slice.key),
      ),
    )
  }, [categorySlices, effectiveSpendableCategories])

  // Calculate non-spendable assets (e.g., property) (for local display)
  // Backend fetches from svc-position with proper FX conversion for projection
  const nonSpendableAssets = useMemo(() => {
    return slicesTotal(
      categorySlices.filter(
        (slice) => !effectiveSpendableCategories.includes(slice.key),
      ),
    )
  }, [categorySlices, effectiveSpendableCategories])

  // Determine if assets are loaded (for enabling asset-dependent tabs)
  const hasAssets = holdsAssets(liquidAssets, nonSpendableAssets)
  // Stable reference for the report container: an inline literal would
  // change identity every render and re-key its Monte Carlo callback.
  const reportAssets = useMemo(
    () => ({
      liquidAssets,
      nonSpendableAssets,
      totalAssets,
      hasAssets,
      isLoaded: true,
    }),
    [liquidAssets, nonSpendableAssets, totalAssets, hasAssets],
  )

  // Calculate weighted blended return rate from per-asset expected return rates
  const blendedReturnRate = useMemo(() => {
    // When using manual assets, calculate weighted rate based on effective rates
    if (usingManualAssets && effectivePlanValues) {
      const assets = parseManualAssets(plan?.manualAssets)
      if (assets) {
        const rateMap: Record<string, number> = {
          CASH: effectivePlanValues.cashReturnRate,
          EQUITY: effectivePlanValues.equityReturnRate,
          ETF: effectivePlanValues.equityReturnRate,
          MUTUAL_FUND: effectivePlanValues.equityReturnRate,
        }

        let totalValue = 0
        let weightedSum = 0

        for (const [category, value] of Object.entries(assets)) {
          if (value <= 0 || category === "RE") continue
          const rate = rateMap[category] ?? DEFAULT_EXPECTED_RETURN
          totalValue += value
          weightedSum += value * rate
        }

        if (totalValue > 0) {
          return weightedSum / totalValue
        }
      }
    }

    if (!holdingsData?.positions) {
      if (!effectivePlanValues) return DEFAULT_EXPECTED_RETURN
      return (
        effectivePlanValues.equityReturnRate *
          effectivePlanValues.equityAllocation +
        effectivePlanValues.cashReturnRate *
          effectivePlanValues.cashAllocation +
        effectivePlanValues.housingReturnRate *
          effectivePlanValues.housingAllocation
      )
    }

    return blendedReturn(Object.values(holdingsData.positions))
  }, [holdingsData, plan?.manualAssets, effectivePlanValues, usingManualAssets])

  // Shown until the projection echoes the owner's ages.
  const currentYear = new Date().getFullYear()
  const currentAge = ownSettings?.yearOfBirth
    ? currentYear - ownSettings.yearOfBirth
    : undefined
  const lifeExpectancy = ownSettings?.lifeExpectancy
  // Age at retiredOn for a retired user, else the target age.
  const retirementAge = planRetirementAge(ownSettings)

  // Identify pension/policy assets with lump sum settings for FV projection
  const lumpSumAssets = useMemo((): LumpSumAsset[] => {
    if (!assetConfigs || !holdingsData?.positions) return []
    const positions = Object.values(holdingsData.positions) as Position[]
    return assetConfigs
      .filter((config) => config.isPension && config.lumpSum)
      .map((config) => {
        const position = positions.find((p) => p.asset.id === config.assetId)
        const moneyValues = position?.moneyValues?.[ValueIn.PORTFOLIO]
        const category =
          position?.asset.effectiveReportCategory ||
          position?.asset.assetCategory?.name ||
          "Policy"
        return {
          config,
          assetName: position?.asset.name || config.assetId,
          currentValue: moneyValues?.marketValue || 0,
          category,
        }
      })
      .filter((item) => item.currentValue > 0)
  }, [assetConfigs, holdingsData])

  // Calculate pre-retirement contributions (for passing to backend)
  const effectiveNetIncome =
    (plan?.workingIncomeMonthly ?? 0) +
    (plan?.bonusMonthly ?? 0) -
    (plan?.taxesMonthly ?? 0)
  const monthlySurplus =
    effectiveNetIncome - (plan?.workingExpensesMonthly || 0)
  const monthlyInvestment =
    monthlySurplus > 0
      ? monthlySurplus * (plan?.investmentAllocationPercent || 0.8)
      : 0

  const property = usePlanPropertyChoice({ plan, isSharedPlan, mutatePlan })

  // Use unified projection hook
  const {
    adjustedProjection,
    baselineProjection,
    isCalculating,
    error: projectionError,
    resetProjection,
  } = useUnifiedProjection({
    plan,
    assets: {
      liquidAssets,
      nonSpendableAssets,
      totalAssets,
      hasAssets,
      isLoaded: true,
    },
    selectedPortfolioIds,
    monthlyInvestment,
    scenario,
    isAtBaseline: !scenarioIsDirty,
    rentalIncome,
    displayCurrency: displayCurrency ?? undefined,
    isSharedPlan,
    property,
    enabled: isSharedPlanResolved,
  })

  // The backend (svc-retire) is authoritative for age: every projection
  // response echoes the demographics it actually used via
  // `RetirementProjection.planInputs` (resolved from the plan OWNER's
  // settings — critical for shared plans, since falling through to
  // independenceSettings would render the VIEWER's age + "Independence
  // (60)" marker on someone else's plan; but also the single source of
  // truth for owned plans — see bc-view #1144). Prefer the echo for
  // every plan; the locally-derived values remain only as a fallback for
  // first paint, before any projection has landed.
  const displayAges = resolveDisplayAges(adjustedProjection?.planInputs, {
    currentAge,
    retirementAge,
    lifeExpectancy,
  })
  const displayCurrentAge = displayAges.currentAge
  const displayRetirementAge = displayAges.retirementAge
  const displayLifeExpectancy = displayAges.lifeExpectancy
  // On a shared plan the scenario states no age; the sliders show the owner's.
  // Shown only: sent, they would override what svc-retire reads itself.
  const shownScenario: ScenarioState = {
    ...scenario,
    currentAge: scenario.currentAge ?? displayCurrentAge ?? null,
    retirementAge: scenario.retirementAge ?? displayRetirementAge ?? null,
    lifeExpectancy: scenario.lifeExpectancy ?? displayLifeExpectancy ?? null,
  }

  // Fetch FV projections for lump sum pension/policy assets, with the assumptions
  // the projection ran on, so both show the same policy.
  const { pensionProjections } = useIndependencePlanProjections(
    lumpSumAssets,
    displayCurrentAge,
    planCurrency,
    adjustedProjection?.planInputs?.inflationRate,
    displayRetirementAge,
  )

  const pensionPayouts = useMemo(
    () => pensionPayoutTotals(pensionProjections, effectiveSpendableCategories),
    [pensionProjections, effectiveSpendableCategories],
  )

  // Display totals: prefer the server's authoritative numbers from the
  // projection echo so composite assets (CPF sub-accounts, future ILP/
  // generic) are reflected in the tile. Local categorySlices roll-up
  // omits composite assets because they aren't svc-position positions —
  // the projection (via PlanAllocationService) is the single source of
  // truth. Fall back to the local sum until the projection lands so the
  // tile renders something on first paint.
  const projectionTotals = adjustedProjection as unknown as
    { totalAssets?: number; liquidAssets?: number } | null | undefined
  const displayTotalAssets =
    projectionTotals?.totalAssets != null
      ? projectionTotals.totalAssets
      : totalAssets
  const displayLiquidAssets =
    projectionTotals?.liquidAssets != null
      ? projectionTotals.liquidAssets
      : liquidAssets

  // Server-side asset breakdown (projection echo) drives the headline
  // category chart so composite policies (CPF / ILP / generic) appear
  // alongside Cash / ETF without bc-view re-deriving from svc-position
  // holdings (which don't see composite balances). Falls back to the
  // local roll-up until the projection lands so the chart renders on
  // first paint.
  const projectionAssetBreakdown = (
    adjustedProjection as unknown as
      | { assetBreakdown?: Array<{ category: string; value: number }> }
      | null
      | undefined
  )?.assetBreakdown
  const displayCategorySlices = useMemo(() => {
    if (projectionAssetBreakdown && projectionAssetBreakdown.length > 0) {
      return serverBreakdownToAllocationSlices(projectionAssetBreakdown)
    }
    return categorySlices
  }, [projectionAssetBreakdown, categorySlices])

  // FIRE data is ready when backend projection has completed with valid metrics
  const fireDataReady =
    !!plan &&
    !!adjustedProjection?.fiMetrics &&
    isAllocationValid &&
    !isCalculating

  const resolvedStrategyView =
    strategyView ?? defaultStrategyView(adjustedProjection?.effectiveStrategy)
  // The FI target is relevant to FIRE and Self-funded (HYBRID) plans — and the
  // "All" lens — but not to a pure Pension plan, which has no number to aim
  // at. It is now a section of "Where you stand" rather than a tab, so this
  // only decides whether that block appears.
  const showFiTab = resolvedStrategyView !== "PENSION"
  // "Your path" needs assets before it can chart anything true.
  const effectiveTab: TabId =
    activeTab === "path" && !hasAssets ? "standing" : activeTab

  // Toggle category spendable status
  const toggleCategory = (category: string): void => {
    setSpendableCategories((prev) =>
      prev.includes(category)
        ? prev.filter((c) => c !== category)
        : [...prev, category],
    )
    // Reset projection when categories change
    resetProjection()
  }

  const handleExport = async (): Promise<void> => {
    if (!plan) return

    try {
      const response = await exportPlan(plan.id)
      if (!response.ok) return
      const result = await response.json()
      const exportData = result.data
      const blob = new Blob([JSON.stringify(exportData, null, 2)], {
        type: "application/json",
      })
      const fileName = `${plan.name.replace(/[^a-z0-9]/gi, "_")}_retirement_plan.json`

      const downloadFallback = (): void => {
        const url = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = fileName
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        URL.revokeObjectURL(url)
      }

      if ("showSaveFilePicker" in window) {
        try {
          const handle = await (
            window as never as {
              showSaveFilePicker: (
                opts: Record<string, unknown>,
              ) => Promise<FileSystemFileHandle>
            }
          ).showSaveFilePicker({
            suggestedName: fileName,
            types: [
              {
                description: "JSON",
                accept: { "application/json": [".json"] },
              },
            ],
          })
          const writable = await handle.createWritable()
          await writable.write(blob)
          await writable.close()
        } catch (pickerErr) {
          if (
            pickerErr instanceof DOMException &&
            pickerErr.name === "AbortError" &&
            pickerErr.message.includes("user aborted")
          )
            return
          downloadFallback()
        }
      } else {
        downloadFallback()
      }
    } catch (err) {
      console.error("Failed to export plan:", err)
    }
  }

  const handleTransfer = async (): Promise<void> => {
    if (!plan || !isClientPlan) return
    setIsTransferring(true)
    setTransferError(null)
    try {
      const response = await transferPlan(plan.id)
      if (response.ok) {
        router.push("/independence")
      } else {
        const errorData = await response.json().catch(() => ({}))
        setTransferError(errorData.message || "Failed to transfer plan")
      }
    } catch (err) {
      console.error("Failed to transfer plan:", err)
      setTransferError("Failed to transfer plan")
    } finally {
      setIsTransferring(false)
    }
  }

  // EditPlanDetailsModal still emits an old ScenarioOverrides shape; bridge
  // those edits into the unified scenario state so the modal keeps working.
  //
  // Intentionally NOT bridged: equityReturnRate / cashReturnRate /
  // housingReturnRate / equityAllocation / cashAllocation / housingAllocation.
  // Return rates live behind the Real Return slider (which adjusts cash+equity
  // proportionally) and allocations are not exposed in the ScenarioBar at all.
  // If a user edits those in the modal we drop them on the floor so we don't
  // mix two competing models.
  const handleApplyDetails = (overrides: {
    monthlyExpenses?: number
    pensionMonthly?: number
    socialSecurityMonthly?: number
    otherIncomeMonthly?: number
    inflationRate?: number
    excludedPortfolioIds?: string[]
    excludedRentalAssetIds?: string[]
    withdrawalOrder?: PendingPlanExclusions["withdrawalOrder"]
  }): void => {
    setScenario({
      ...(overrides.monthlyExpenses != null && {
        monthlyExpenses: overrides.monthlyExpenses,
      }),
      ...(overrides.pensionMonthly != null && {
        pensionMonthly: overrides.pensionMonthly,
      }),
      ...(overrides.socialSecurityMonthly != null && {
        socialSecurityMonthly: overrides.socialSecurityMonthly,
      }),
      ...(overrides.otherIncomeMonthly != null && {
        otherIncomeMonthly: overrides.otherIncomeMonthly,
      }),
      ...(overrides.inflationRate != null && {
        inflation: overrides.inflationRate,
      }),
    })
    // Exclusion + withdrawal-order edits land in page state and get written
    // on save — none of them are part of the projection scenario, just
    // plan-level filters/settings.
    if (
      overrides.excludedPortfolioIds != null ||
      overrides.excludedRentalAssetIds != null ||
      overrides.withdrawalOrder != null
    ) {
      setPendingExclusions((prev) => ({
        excludedPortfolioIds:
          overrides.excludedPortfolioIds ?? prev?.excludedPortfolioIds,
        excludedRentalAssetIds:
          overrides.excludedRentalAssetIds ?? prev?.excludedRentalAssetIds,
        withdrawalOrder: overrides.withdrawalOrder ?? prev?.withdrawalOrder,
      }))
    }
    setShowEditDetailsModal(false)
  }

  // Save scenario to backend (update existing or create new plan). Maps the
  // unified ScenarioState back into the plan-shaped fields the backend
  // PlanRequest expects. Liquid assets, currentAge and lifeExpectancy are
  // NOT persisted via this path — they live on holdings + UserSettings.
  const handleSaveScenario = async (
    mode: "update" | "new",
    newPlanName?: string,
  ): Promise<void> => {
    if (!plan) return
    setIsSaving(true)
    try {
      // Full-plan echo: svc-retire's PATCH replaces every field it receives
      // and defaults the ones it doesn't, so a partial body silently resets
      // settings like planningHorizonYears/expensesCurrency/feeRate. Only
      // name, the income/expense sliders, inflation, applyRealReturn's
      // derived rates and pending exclusions/withdrawal order are overridden
      // here — every other field (including allocations, which aren't
      // slider-controlled) is echoed straight back from `plan`.
      const updates = scenarioToPlanUpdatePayload(
        scenario,
        plan,
        pendingExclusions,
      )

      if (mode === "update") {
        const response = await updatePlan(plan.id, updates)
        if (response.ok) {
          const updatedPlan = await response.json()
          await mutatePlan(updatedPlan, false)
          resetScenario()
          setPendingExclusions(null)
          setShowSaveDialog(false)
          setPlanVersion((v) => v + 1)
        }
      } else {
        const copyName = newPlanName || `${plan.name} (Scenario)`
        const copyResponse = await copyPlan(plan.id, copyName)
        if (copyResponse.ok) {
          const copyResult = await copyResponse.json()
          const newPlanId = copyResult.data.id
          const patchResponse = await updatePlan(newPlanId, updates)
          if (!patchResponse.ok) {
            console.error("Failed to apply scenario overrides to copied plan")
          }
          resetScenario()
          setPendingExclusions(null)
          setShowSaveDialog(false)
          router.push(`/independence/plans/${newPlanId}`)
        }
      }
    } catch (err) {
      console.error("Failed to save scenario:", err)
    } finally {
      setIsSaving(false)
    }
  }

  if (planError) {
    return (
      <div className="min-h-screen bg-gray-50 py-8">
        <div className="container mx-auto px-4">
          <Alert>Failed to load plan. Please try again.</Alert>
        </div>
      </div>
    )
  }

  if (!plan) {
    return (
      <div className="min-h-screen bg-gray-50 py-8">
        <div className="container mx-auto px-4 text-center">
          <Spinner label="Loading plan..." size="lg" />
        </div>
      </div>
    )
  }

  if (isReportView) {
    const backLink = (
      <Link
        href={`/independence/plans/${plan.id}`}
        className="mt-3 inline-block text-independence-700 hover:underline"
      >
        Back to plan
      </Link>
    )
    // One level of JSX: no assets, ready, failed, still calculating.
    const reportBody = (): React.ReactElement => {
      if (!hasAssets) {
        return (
          <div className="py-12 text-center text-gray-600">
            <p>This plan has no assets yet, so there is nothing to report.</p>
            {backLink}
          </div>
        )
      }
      if (adjustedProjection && displayLifeExpectancy !== undefined) {
        return (
          <IndependenceReportContainer
            plan={plan}
            projection={adjustedProjection}
            baselineProjection={baselineProjection}
            assets={reportAssets}
            scenario={scenario}
            monthlyInvestment={monthlyInvestment}
            rentalIncome={rentalIncome}
            displayCurrency={displayCurrency ?? undefined}
            effectiveCurrency={effectiveCurrency}
            planCurrency={planCurrency}
            ages={{
              currentAge: displayCurrentAge,
              retirementAge: displayRetirementAge,
              lifeExpectancy: displayLifeExpectancy,
            }}
            hideValues={hideValues}
            property={property}
            isSharedPlan={isSharedPlan}
          />
        )
      }
      if (!isCalculating && projectionError) {
        return (
          <div className="py-12 text-center text-gray-600">
            <p>
              The projection could not be calculated:{" "}
              <ProjectionFailure
                error={projectionError}
                isSharedPlan={isSharedPlan}
              />
            </p>
            {backLink}
          </div>
        )
      }
      return (
        <div className="text-center py-12">
          <Spinner label="Preparing report..." size="lg" />
        </div>
      )
    }
    return (
      <>
        <Head>
          <title>{plan.name} | Independence analysis | Beancounter</title>
        </Head>
        <div className="min-h-screen bg-gray-50 py-4 print:bg-white print:py-0">
          <div className="container mx-auto px-4 print:px-0">
            {reportBody()}
          </div>
        </div>
      </>
    )
  }

  return (
    <>
      <Head>
        <title>{plan.name} | Independence Planning | Beancounter</title>
      </Head>

      <div className="min-h-screen bg-gray-50 py-4">
        <div className="container mx-auto px-4">
          {/* Compact Header */}
          <PlanViewHeader
            planName={plan.name}
            planId={plan.id}
            planningHorizonYears={plan.planningHorizonYears}
            planCurrency={planCurrency}
            displayCurrency={displayCurrency}
            availableCurrencies={availableCurrencies}
            onCurrencyChange={setDisplayCurrency}
            onExport={handleExport}
          />

          {/* Client Plan Banner */}
          {isClientPlan && (
            <div className="mb-4 rounded-lg bg-blue-50 border border-blue-200 px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <i className="fas fa-user-tie text-blue-600"></i>
                <span className="text-sm text-blue-800">
                  {"Managing for client"}: {plan.clientId}
                </span>
              </div>
              <button
                onClick={handleTransfer}
                disabled={isTransferring}
                className="text-sm px-3 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {isTransferring ? "Transferring..." : "Transfer to Client"}
              </button>
            </div>
          )}
          {transferError && (
            <div className="mb-4">
              <Alert>{transferError}</Alert>
            </div>
          )}

          {projectionError && (
            <div className="mb-4">
              <Alert>
                The projection could not be calculated:{" "}
                <ProjectionFailure
                  error={projectionError}
                  isSharedPlan={isSharedPlan}
                />
              </Alert>
            </div>
          )}

          {/* Loading Overlay - shown during initial projection calculation */}
          {isCalculating && !adjustedProjection && (
            <div className="fixed inset-0 bg-white/80 z-40 flex items-center justify-center">
              <div className="text-center">
                <Spinner label="Calculating projections..." size="lg" />
                <p className="text-gray-500 text-sm mt-1">
                  Fetching assets and running calculations
                </p>
              </div>
            </div>
          )}

          {adjustedProjection && (
            <PlanWarnings projection={adjustedProjection} className="mb-4" />
          )}
          {adjustedProjection && !hideValues && (
            <PlanHomeNote
              projection={adjustedProjection}
              neverSell={property?.neverSell ?? false}
            />
          )}

          {/* Allocation Warning Banner */}
          {!isAllocationValid && (
            <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg">
              <div className="flex items-start gap-3">
                <i className="fas fa-exclamation-triangle text-red-600 mt-0.5"></i>
                <div>
                  <p className="font-medium text-red-800">
                    Invalid Asset Allocation
                  </p>
                  <p className="text-sm text-red-700 mt-1">
                    Your asset allocation totals {allocationTotalPercent}% but
                    must equal 100%. Projections are disabled until this is
                    corrected.{" "}
                    <Link
                      href={editPhaseHref(plan.id, router.asPath)}
                      className="underline font-medium hover:text-red-900"
                    >
                      Edit plan to fix
                    </Link>
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Sticky scenario panel — drives projection, Stress Test and the
              Wealth-tab card. Replaces the old What-If modal + summary bar. */}
          {plan && (
            <ScenarioBar
              scenario={shownScenario}
              onScenarioChange={setScenario}
              onReset={resetScenario}
              onSave={() => setShowSaveDialog(true)}
              isDirty={scenarioIsDirty}
              currency={effectiveCurrency}
              fiMetrics={adjustedProjection?.fiMetrics}
              view={
                strategyView ??
                defaultStrategyView(adjustedProjection?.effectiveStrategy)
              }
              onViewChange={setStrategyView}
              headlineMetric={
                strategyView === null
                  ? adjustedProjection?.effectiveHeadlineMetric
                  : undefined
              }
              derivedLiquidAssets={liquidAssets}
              planInflation={plan.inflationRate}
              planCashRate={plan.cashReturnRate}
              planEquityRate={plan.equityReturnRate}
              planCashAlloc={plan.cashAllocation}
              pathToHorizon={adjustedProjection?.pathToHorizon}
              retired={!!ownSettings?.retiredOn}
            />
          )}

          {/* Tab Navigation */}
          <PlanTabNavigation
            activeTab={effectiveTab}
            onTabChange={setActiveTab}
            hasAssets={hasAssets}
          />
          {hasAssets && (
            <div className="-mt-2 mb-4 text-right">
              <Link
                href={`/independence/plans/${plan.id}?view=report`}
                className="text-xs text-gray-500 hover:text-gray-900"
              >
                <i className="fas fa-file-lines mr-1" aria-hidden="true" />
                Independence analysis report
              </Link>
            </div>
          )}

          {/* ——— Where you stand ——— */}
          {effectiveTab === "standing" && (
            <div className="space-y-6">
              <DetailsTabContent
                plan={plan}
                scenario={scenario}
                projection={adjustedProjection}
                rentalIncome={rentalIncome}
                effectiveCurrency={effectiveCurrency}
                planCurrency={planCurrency}
                onEditDetails={() => setShowEditDetailsModal(true)}
                liquidAssets={displayLiquidAssets}
                blendedReturnRate={blendedReturnRate}
                currentAge={displayCurrentAge}
                retirementAge={displayRetirementAge}
                effectiveFxRate={effectiveFxRate}
                excludedPensionFV={pensionPayouts.excluded}
                includedPensionFvDifferential={pensionPayouts.gainOfSpendable}
                pensionNotProjected={pensionPayouts.notProjected}
                isSharedPlan={isSharedPlan}
              />

              {/* The FI target used to be a tab of its own, one across from
                  the summary that answers the same question. It belongs under
                  the same heading. */}
              {showFiTab && (
                <PlanFiOverviewTab
                  plan={plan}
                  projection={adjustedProjection}
                  scenario={scenario}
                  assets={{
                    liquidAssets,
                    nonSpendableAssets,
                    totalAssets,
                    hasAssets,
                    isLoaded: true,
                  }}
                  monthlyInvestment={monthlyInvestment}
                  rentalIncome={rentalIncome}
                  displayCurrency={displayCurrency ?? undefined}
                  effectiveCurrency={effectiveCurrency}
                  currentAge={displayCurrentAge}
                  isCalculating={isCalculating}
                  hideValues={hideValues}
                  property={property}
                  isSharedPlan={isSharedPlan}
                  onOpenStressTest={() => {
                    setActiveTab("path")
                    setStressOpen(true)
                  }}
                />
              )}

              {/* "Metrics" was a sixth tab holding the working behind these
                  figures. It is evidence, so it opens on request. */}
              <details className="group rounded-xl border border-gray-200 bg-white">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium text-gray-700 hover:text-gray-900 sm:px-6">
                  <i
                    aria-hidden="true"
                    className="fas fa-chevron-right text-xs text-gray-400 transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none"
                  />
                  Show the working behind these numbers
                </summary>
                <div className="border-t border-gray-100 px-4 py-4 sm:px-6">
                  <AssetsTabContent
                    projection={adjustedProjection}
                    effectivePlanValues={effectivePlanValues}
                    blendedReturnRate={blendedReturnRate}
                    currentAge={displayCurrentAge}
                    retirementAge={displayRetirementAge}
                    effectiveCurrency={effectiveCurrency}
                    fireDataReady={fireDataReady}
                    view={
                      strategyView ??
                      defaultStrategyView(adjustedProjection?.effectiveStrategy)
                    }
                  />
                </div>
              </details>
            </div>
          )}

          {/* ——— Your path ——— */}
          {effectiveTab === "path" && (
            <div className="space-y-6">
              <TimelineTabContent
                projection={adjustedProjection}
                baselineProjection={baselineProjection}
                retirementAge={displayRetirementAge}
                lifeExpectancy={displayLifeExpectancy}
                hideValues={hideValues}
                isCalculating={isCalculating}
                effectiveCurrency={effectiveCurrency}
              />

              {property &&
                (property.own ? (
                  <PropertySaleChoice choice={property.own} />
                ) : (
                  <StagePropertyChoice
                    neverSell={property.neverSell}
                    journeyId={property.journeyId}
                  />
                ))}

              {/* The stress test was its own tab, which made "what happens
                  normally" and "what happens when it doesn't" feel like
                  unrelated subjects. It is the same path under worse
                  conditions, so it sits with the path. */}
              <details
                className="group rounded-xl border border-gray-200 bg-white"
                open={stressOpen}
                onToggle={(e) =>
                  setStressOpen((e.currentTarget as HTMLDetailsElement).open)
                }
              >
                <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium text-gray-700 hover:text-gray-900 sm:px-6">
                  <i
                    aria-hidden="true"
                    className="fas fa-chevron-right text-xs text-gray-400 transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none"
                  />
                  Test this path against bad markets
                </summary>
                <div className="border-t border-gray-100 px-4 py-4 sm:px-6">
                  <MonteCarloTab
                    plan={plan}
                    assets={{
                      liquidAssets,
                      nonSpendableAssets,
                      totalAssets,
                      hasAssets,
                      isLoaded: true,
                    }}
                    monthlyInvestment={monthlyInvestment}
                    scenario={scenario}
                    rentalIncome={rentalIncome}
                    displayCurrency={displayCurrency ?? undefined}
                    hideValues={hideValues}
                    currency={effectiveCurrency}
                    displayProjection={adjustedProjection}
                    property={property}
                    isSharedPlan={isSharedPlan}
                  />
                </div>
              </details>
            </div>
          )}

          {/* ——— Set up: what this stage can spend ——— */}
          {effectiveTab === "setup" &&
            (isSharedPlan && displayCategorySlices.length === 0 ? (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-blue-900">
                <p className="font-medium mb-1">
                  <i className="fas fa-share-alt mr-2"></i>
                  Owner-scoped projection
                </p>
                <p>
                  Per-category asset breakdown for this shared plan needs the
                  plan owner to also share their portfolios with you. The
                  projection uses the owner&apos;s holdings via a server-side
                  fetch.
                </p>
              </div>
            ) : (
              <AssetsBreakdown
                categorySlices={displayCategorySlices}
                spendableCategories={spendableCategories}
                onToggleCategory={toggleCategory}
                pensionProjections={pensionProjections}
                totalAssets={displayTotalAssets}
                liquidAssets={displayLiquidAssets}
                leftOut={
                  projectionTotals?.totalAssets != null
                    ? adjustedProjection?.leftOut
                    : mergeLeftOut(categorySlices.map((s) => s.leftOut))
                }
                effectiveCurrency={effectiveCurrency}
                effectiveFxRate={effectiveFxRate}
                isCalculating={isCalculating}
                holdingsLoaded={!!holdingsData}
                usingManualAssets={usingManualAssets}
                isRefreshingHoldings={isRefreshingHoldings}
                onRefreshHoldings={() => refreshHoldings()}
                cpfSubAccountsByCategoryKey={cpfSubAccountsByCategoryKey}
              />
            ))}
        </div>
      </div>

      {/* Save Scenario Dialog */}
      <SaveScenarioDialog
        isOpen={showSaveDialog}
        onClose={() => setShowSaveDialog(false)}
        onSave={handleSaveScenario}
        planName={plan.name}
        isSaving={isSaving}
      />

      {/* Edit Details Modal - conditionally mounted so each open starts
          with fresh form state derived from the current plan. */}
      {showEditDetailsModal && (
        <EditPlanDetailsModal
          key={`edit-modal-v${planVersion}`}
          onClose={() => setShowEditDetailsModal(false)}
          onApply={handleApplyDetails}
          plan={plan}
        />
      )}
    </>
  )
}

export default withPageAuthRequired(PlanView)
