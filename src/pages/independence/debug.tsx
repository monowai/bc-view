import React, { useEffect, useMemo, useState } from "react"
import { withPageAuthRequired } from "@auth0/nextjs-auth0/client"
import Head from "next/head"
import Link from "next/link"
import useSwr from "swr"
import { simpleFetcher, holdingKey } from "@utils/api/fetchHelper"
import {
  PlansResponse,
  ProjectionResponse,
  RetirementPlan,
  RetirementProjection,
} from "types/independence"
import { HoldingContract } from "types/beancounter"
import { useAssetBreakdown } from "@components/features/independence"
import { useIndependenceSettings } from "@components/features/independence/useIndependenceSettings"
import Spinner from "@components/ui/Spinner"
import Alert from "@components/ui/Alert"
import ProjectionFailure from "@components/features/independence/ProjectionFailure"
import { restingSlider } from "@components/features/independence/restingSlider"
import { plansKey, projectionKey } from "@utils/api/client/independence"
import { throwIfFailed } from "@utils/api/client/request"
import { planRetirementAge } from "@lib/independence/age"
import { lessKnown } from "@lib/known"

const PROJECTION_DEBOUNCE_MS = 300

/** Whose ages the sliders start from. An age never set is not guessed. */
interface OwnerAges {
  yearOfBirth?: number
  retirementAge?: number
  lifeExpectancy?: number
}

interface Sliders {
  /** An age is null when it is not set: shown so, and left out of requests. */
  currentAge: number | null
  retirementAge: number | null
  lifeExpectancy: number | null
  liquidAssets: number
  monthlyExpenses: number
  pensionMonthly: number
  socialSecurityMonthly: number
  otherIncomeMonthly: number
  equityReturnRate: number
  inflationRate: number
}

function planToSliders(
  plan: RetirementPlan,
  liquidFromAssets: number,
  owner: OwnerAges,
): Sliders {
  // RetirementPlan entity doesn't persist yearOfBirth/lifeExpectancy —
  // those live on UserIndependenceSettings.
  const yearOfBirth = plan.yearOfBirth ?? owner.yearOfBirth
  return {
    currentAge: yearOfBirth ? new Date().getFullYear() - yearOfBirth : null,
    retirementAge: owner.retirementAge ?? null,
    lifeExpectancy: plan.lifeExpectancy ?? owner.lifeExpectancy ?? null,
    liquidAssets: Math.round(liquidFromAssets),
    monthlyExpenses: plan.monthlyExpenses,
    pensionMonthly: plan.pensionMonthly,
    socialSecurityMonthly: plan.socialSecurityMonthly,
    otherIncomeMonthly: plan.otherIncomeMonthly,
    equityReturnRate: plan.equityReturnRate,
    inflationRate: plan.inflationRate,
  }
}

interface LocalMetrics {
  fiNumber: number
  firePct: number
  raPct: number | null
  bridgePct: number | null
  covPct: number
  pvToday: number | null
  bridgeYears: number | null
  yearsToRetirement: number | null
  yearsInRetirement: number | null
  realReturnRate: number
  netMonthlyExpenses: number
  totalMonthlyIncome: number
}

function annuityPv(rate: number, periods: number): number {
  if (periods <= 0) return 0
  if (rate <= 0) return periods
  return (1 - Math.pow(1 + rate, -periods)) / rate
}

/** Years between two ages, at least [floor]: null when either is not set. */
function yearsBetween(
  from: number | null,
  to: number | null,
  floor: number,
): number | null {
  const years = lessKnown(to, from)
  return years === null ? null : Math.max(floor, years)
}

function computeLocal(s: Sliders): LocalMetrics {
  const yearsToRetirement = yearsBetween(s.currentAge, s.retirementAge, 1)
  const yearsInRetirement = yearsBetween(s.retirementAge, s.lifeExpectancy, 0)
  const pensionMonthly =
    s.pensionMonthly + s.socialSecurityMonthly + s.otherIncomeMonthly
  const totalMonthlyIncome = pensionMonthly
  const netMonthlyExpenses = Math.max(0, s.monthlyExpenses - totalMonthlyIncome)
  const fiNumber = netMonthlyExpenses * 12 * 25
  const firePct = fiNumber > 0 ? (s.liquidAssets / fiNumber) * 100 : 100
  const realReturnRate = s.equityReturnRate - s.inflationRate

  let raPct: number | null = null
  let pvToday: number | null = null
  if (
    yearsToRetirement !== null &&
    yearsInRetirement !== null &&
    yearsInRetirement > 0 &&
    fiNumber > 0 &&
    pensionMonthly > 0 &&
    realReturnRate > 0
  ) {
    const pvAtRetirement =
      pensionMonthly * 12 * annuityPv(realReturnRate, yearsInRetirement)
    pvToday = pvAtRetirement / Math.pow(1 + realReturnRate, yearsToRetirement)
    raPct = ((s.liquidAssets + pvToday) / fiNumber) * 100
  }

  let bridgePct: number | null = null
  const annualExp = s.monthlyExpenses * 12
  const bridgeYears =
    annualExp > 0 ? s.liquidAssets / annualExp : yearsToRetirement
  if (
    yearsToRetirement !== null &&
    bridgeYears !== null &&
    pensionMonthly > 0
  ) {
    bridgePct = Math.min((bridgeYears / yearsToRetirement) * 100, 100)
  }

  const covPct =
    s.monthlyExpenses > 0 ? (pensionMonthly / s.monthlyExpenses) * 100 : 100

  return {
    fiNumber,
    firePct,
    raPct,
    bridgePct,
    covPct,
    pvToday,
    bridgeYears,
    yearsToRetirement,
    yearsInRetirement,
    realReturnRate,
    netMonthlyExpenses,
    totalMonthlyIncome,
  }
}

const fmt = (n: number, digits = 0): string =>
  n.toLocaleString("en-US", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  })

const fmtPct = (n: number | null | undefined, digits = 1): string =>
  n == null ? "—" : `${n.toFixed(digits)}%`

const fmtMoney = (currency: string, n: number | null | undefined): string =>
  n == null ? "—" : `${currency} ${fmt(Math.round(n))}`

const fmtYears = (n: number | null | undefined, digits = 0): string =>
  n == null ? "—" : `${n.toFixed(digits)}y`

const fmtAge = (n: number | null): string => (n === null ? "not set" : `${n}`)

function colorFor(pct: number | null | undefined): string {
  if (pct == null) return "bg-gray-300"
  if (pct < 50) return "bg-red-600"
  if (pct < 80) return "bg-amber-500"
  return "bg-green-600"
}

function textColorFor(pct: number | null | undefined): string {
  if (pct == null) return "text-gray-500"
  if (pct < 50) return "text-red-600"
  if (pct < 80) return "text-amber-700"
  return "text-green-700"
}

function diffBadge(
  backend: number | null | undefined,
  local: number | null | undefined,
): React.ReactElement | null {
  if (backend == null || local == null) return null
  const diff = backend - local
  if (Math.abs(diff) < 0.5) {
    return (
      <span className="text-xs text-green-700 font-mono">
        Δ {diff >= 0 ? "+" : ""}
        {diff.toFixed(2)}pp ✓
      </span>
    )
  }
  return (
    <span className="text-xs text-amber-700 font-mono">
      Δ {diff >= 0 ? "+" : ""}
      {diff.toFixed(2)}pp
    </span>
  )
}

interface GaugeProps {
  title: string
  formula: string
  backendPct: number | null | undefined
  localPct: number | null | undefined
  metaParts: React.ReactNode
}

function Gauge({
  title,
  formula,
  backendPct,
  localPct,
  metaParts,
}: GaugeProps): React.ReactElement {
  const displayPct = backendPct ?? 0
  const clamped = Math.max(0, Math.min(100, displayPct))
  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4 mb-3 shadow-sm">
      <div className="flex justify-between items-start mb-2">
        <div>
          <div className="text-sm font-semibold text-gray-900">{title}</div>
          <div className="text-xs text-gray-500 font-mono">{formula}</div>
        </div>
        <div className="text-right">
          <div
            className={`text-2xl font-mono font-semibold ${textColorFor(backendPct)}`}
          >
            {fmtPct(backendPct)}
          </div>
          <div className="text-xs text-gray-500 font-mono">
            local {fmtPct(localPct)}
          </div>
          {diffBadge(backendPct, localPct)}
        </div>
      </div>
      <div className="h-2 bg-gray-100 rounded overflow-hidden mb-2">
        <div
          className={`h-full transition-all ${colorFor(backendPct)}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      <div className="text-xs text-gray-600">{metaParts}</div>
    </div>
  )
}

interface SliderFieldProps {
  label: string
  /** Null when not set. */
  value: number | null
  min: number
  max: number
  step: number
  format?: (n: number) => string
  onChange: (n: number) => void
}

function SliderField({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: SliderFieldProps): React.ReactElement {
  const display = value === null ? "Not set" : (format ?? fmt)(value)
  return (
    <div className="mb-3">
      <label className="flex justify-between text-xs text-gray-500 mb-1">
        <span>{label}</span>
        <span className="font-mono text-gray-900">{display}</span>
      </label>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        {...restingSlider(value, min, onChange)}
        aria-valuetext={display}
        className="w-full accent-independence-600"
      />
    </div>
  )
}

function IndependenceDebug(): React.ReactElement {
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null)
  const [sliders, setSliders] = useState<Sliders | null>(null)
  const [projection, setProjection] = useState<RetirementProjection | null>(
    null,
  )
  const [projError, setProjError] = useState<Error | null>(null)
  const [projLoading, setProjLoading] = useState(false)
  // Last POSTed body — surfaced on the debug page so any viewer-scoped
  // value sneaking into a shared-plan projection request is visible
  // without DevTools. Catches the class of leak that produced the
  // shared-plan rollout bugs (portfolioIds, rentalIncomeMonthly, ages).
  const [lastRequestBody, setLastRequestBody] = useState<Record<
    string,
    unknown
  > | null>(null)

  const { data: plansData, isLoading: plansLoading } = useSwr<PlansResponse>(
    plansKey,
    simpleFetcher(plansKey),
  )

  const holdingKeyUrl = holdingKey("aggregated", "today")
  const { data: holdingsResponse, isLoading: holdingsLoading } = useSwr<{
    data: HoldingContract
  }>(holdingKeyUrl, simpleFetcher(holdingKeyUrl), {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 60000,
  })

  const holdingsData = holdingsLoading ? undefined : holdingsResponse?.data
  const assets = useAssetBreakdown(holdingsData)

  const { settings } = useIndependenceSettings()

  const plans = useMemo(() => plansData?.data ?? [], [plansData])
  const sharedPlanIdSet = useMemo(
    () => new Set(plansData?.sharedPlanIds ?? []),
    [plansData?.sharedPlanIds],
  )
  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) ?? null,
    [plans, selectedPlanId],
  )
  const isSharedPlan = useMemo(
    () => (selectedPlanId ? sharedPlanIdSet.has(selectedPlanId) : false),
    [selectedPlanId, sharedPlanIdSet],
  )

  // Auto-select primary plan once data loads. Render-phase "store previous
  // value" pattern keyed on the plans list so the selection is seeded once
  // when data lands, without a set-state effect.
  const [prevPlans, setPrevPlans] = useState(plans)
  if (plans !== prevPlans) {
    setPrevPlans(plans)
    if (!selectedPlanId && plans.length > 0) {
      const primary = plans.find((p) => p.isPrimary) ?? plans[0]
      setSelectedPlanId(primary.id)
    }
  }

  // Seed sliders when plan, assets, projection, or settings change.
  // For shared plans the demographics come from the projection response
  // (plan owner's settings) and the liquid total comes from the backend
  // (M2M resolves owner's holdings); the viewer's own settings + holdings
  // are deliberately ignored.
  //
  // Render-phase "store previous value" pattern: re-seed whenever any of the
  // trigger values change, preserving the original guards. Avoids a
  // set-state-in-effect. The triggers mirror the former effect dep array —
  // `selectedPlan` is compared by reference (it can change without its id
  // changing, e.g. after the plans list refreshes) and the rest as a
  // primitive signature.
  const ownerAges: OwnerAges = isSharedPlan
    ? (projection?.planInputs ?? {})
    : {
        yearOfBirth: settings?.yearOfBirth,
        retirementAge: planRetirementAge(settings),
        lifeExpectancy: settings?.lifeExpectancy,
      }
  const seedSignature = [
    assets.hasAssets,
    assets.liquidAssets,
    ownerAges.yearOfBirth,
    ownerAges.retirementAge,
    ownerAges.lifeExpectancy,
    isSharedPlan,
    projection?.liquidAssets,
  ].join("|")
  const [prevSeed, setPrevSeed] = useState<{
    plan: typeof selectedPlan
    signature: string
  }>({ plan: selectedPlan, signature: seedSignature })
  if (selectedPlan !== prevSeed.plan || seedSignature !== prevSeed.signature) {
    setPrevSeed({ plan: selectedPlan, signature: seedSignature })
    if (selectedPlan && (isSharedPlan || assets.hasAssets)) {
      const seedLiquid = isSharedPlan
        ? (projection?.liquidAssets ?? 0)
        : assets.liquidAssets
      // Nothing to slide from when something held has no known value.
      if (seedLiquid !== null) {
        setSliders(planToSliders(selectedPlan, seedLiquid, ownerAges))
      }
    }
  }

  // Debounced backend recalculation.
  // AbortController per scheduled request prevents stale responses (slider drag
  // can fire request N+1 before N returns; without abort the older response can
  // land last and overwrite the fresh state).
  useEffect(() => {
    if (!selectedPlan || !sliders) return undefined
    if (!isSharedPlan && !assets.hasAssets) return undefined
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setProjLoading(true)
      setProjError(null)
      try {
        // Shared plan: omit ages + liquidAssets/nonSpendableAssets so
        // svc-retire resolves them from the OWNER's settings + holdings.
        // Sending the viewer's slider values overrides StartingStateResolver's
        // owner-settings fallback and yields the viewer's retirement
        // timeline instead of the owner's (same leak as scenarioToPayload).
        const body: Record<string, unknown> = {
          currency: selectedPlan.expensesCurrency,
          monthlyExpenses: sliders.monthlyExpenses,
          pensionMonthly: sliders.pensionMonthly,
          socialSecurityMonthly: sliders.socialSecurityMonthly,
          otherIncomeMonthly: sliders.otherIncomeMonthly,
          equityReturnRate: sliders.equityReturnRate,
          inflationRate: sliders.inflationRate,
          includeDebug: true,
        }
        if (!isSharedPlan) {
          body.currentAge = sliders.currentAge ?? undefined
          body.retirementAge = sliders.retirementAge ?? undefined
          body.lifeExpectancy = sliders.lifeExpectancy ?? undefined
          body.liquidAssets = sliders.liquidAssets
          body.nonSpendableAssets = assets.nonSpendableAssets
        }
        const sent = JSON.stringify(body)
        setLastRequestBody(JSON.parse(sent))
        const res = await fetch(projectionKey(selectedPlan.id), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: sent,
          signal: controller.signal,
        })
        await throwIfFailed(res, `Projection failed: ${res.status}`)
        const result: ProjectionResponse = await res.json()
        if (!controller.signal.aborted) {
          setProjection(result.data)
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return
        if (!controller.signal.aborted) {
          setProjError(err instanceof Error ? err : new Error(String(err)))
        }
      } finally {
        if (!controller.signal.aborted) {
          setProjLoading(false)
        }
      }
    }, PROJECTION_DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [
    selectedPlan,
    sliders,
    assets.hasAssets,
    assets.nonSpendableAssets,
    isSharedPlan,
  ])

  const local = sliders ? computeLocal(sliders) : null
  const fiMetrics = projection?.fiMetrics
  const planInputs = projection?.planInputs
  const currency = selectedPlan?.expensesCurrency ?? "$"

  const updateSlider = (key: keyof Sliders) => (n: number) => {
    setSliders((prev) => (prev ? { ...prev, [key]: n } : prev))
  }

  return (
    <>
      <Head>
        <title>Independence Debug | Beancounter</title>
      </Head>

      <div className="min-h-screen bg-gray-50">
        <div className="container mx-auto px-4 py-6">
          <div className="flex justify-between items-start mb-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">
                Independence Metric Debug
              </h1>
              <p className="text-sm text-gray-600">
                Compare svc-retire FI metrics against local playground formulas.
                Sliders override projection inputs (local-only — nothing saved).
              </p>
            </div>
            <Link
              href="/independence"
              className="text-sm text-independence-700 hover:text-independence-800"
            >
              ← Plans
            </Link>
          </div>

          {(plansLoading || holdingsLoading) && (
            <Spinner label="Loading plans…" />
          )}

          {!plansLoading && plans.length === 0 && (
            <Alert>No plans found. Create one first.</Alert>
          )}

          {selectedPlan && sliders && (
            <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-6">
              {/* Sliders */}
              <aside className="bg-white rounded-lg border border-gray-200 p-5">
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">
                  Plan
                </label>
                <select
                  value={selectedPlanId ?? ""}
                  onChange={(e) => {
                    setSelectedPlanId(e.target.value)
                    setProjection(null)
                  }}
                  className="w-full mb-4 border border-gray-300 rounded px-2 py-1.5 text-sm"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.isPrimary ? " ★" : ""}
                    </option>
                  ))}
                </select>

                <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 mt-4">
                  Person
                </h2>
                <SliderField
                  label="Current age"
                  value={sliders.currentAge}
                  min={25}
                  max={75}
                  step={1}
                  onChange={updateSlider("currentAge")}
                />
                <SliderField
                  label="Retirement age"
                  value={sliders.retirementAge}
                  min={Math.max((sliders.currentAge ?? 0) + 1, 40)}
                  max={80}
                  step={1}
                  onChange={updateSlider("retirementAge")}
                />
                <SliderField
                  label="Life expectancy"
                  value={sliders.lifeExpectancy}
                  min={Math.max((sliders.retirementAge ?? 0) + 1, 70)}
                  max={105}
                  step={1}
                  onChange={updateSlider("lifeExpectancy")}
                />

                <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 mt-4">
                  Money ({currency})
                </h2>
                <SliderField
                  label="Liquid assets"
                  value={sliders.liquidAssets}
                  min={0}
                  max={Math.max(2_000_000, sliders.liquidAssets * 2)}
                  step={5000}
                  onChange={updateSlider("liquidAssets")}
                />
                <SliderField
                  label="Monthly expenses"
                  value={sliders.monthlyExpenses}
                  min={0}
                  max={20000}
                  step={100}
                  onChange={updateSlider("monthlyExpenses")}
                />
                <SliderField
                  label="Pension / mo"
                  value={sliders.pensionMonthly}
                  min={0}
                  max={10000}
                  step={50}
                  onChange={updateSlider("pensionMonthly")}
                />
                <SliderField
                  label="Social security / mo"
                  value={sliders.socialSecurityMonthly}
                  min={0}
                  max={10000}
                  step={50}
                  onChange={updateSlider("socialSecurityMonthly")}
                />
                <SliderField
                  label="Other income / mo"
                  value={sliders.otherIncomeMonthly}
                  min={0}
                  max={10000}
                  step={50}
                  onChange={updateSlider("otherIncomeMonthly")}
                />

                <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 mt-4">
                  Rates
                </h2>
                <SliderField
                  label="Equity return"
                  value={sliders.equityReturnRate}
                  min={0}
                  max={0.15}
                  step={0.001}
                  format={(n) => `${(n * 100).toFixed(2)}%`}
                  onChange={updateSlider("equityReturnRate")}
                />
                <SliderField
                  label="Inflation"
                  value={sliders.inflationRate}
                  min={0}
                  max={0.1}
                  step={0.001}
                  format={(n) => `${(n * 100).toFixed(2)}%`}
                  onChange={updateSlider("inflationRate")}
                />
              </aside>

              {/* Preview */}
              <div>
                {projError && (
                  <div className="mb-3">
                    <Alert>
                      <ProjectionFailure
                        error={projError}
                        isSharedPlan={isSharedPlan}
                      />
                    </Alert>
                  </div>
                )}

                <div className="bg-white rounded-lg border border-gray-200 p-4 mb-4 text-sm text-gray-700">
                  <div className="flex justify-between items-baseline mb-1">
                    <strong className="text-gray-900">
                      {selectedPlan.name}
                    </strong>
                    {projLoading && <Spinner label="Recalculating…" />}
                  </div>
                  Age <b>{fmtAge(sliders.currentAge)}</b>, retire at{" "}
                  <b>{fmtAge(sliders.retirementAge)}</b> (in{" "}
                  {fmtYears(local?.yearsToRetirement)}), live to{" "}
                  <b>{fmtAge(sliders.lifeExpectancy)}</b>. Liquid{" "}
                  <b>{fmtMoney(currency, sliders.liquidAssets)}</b>. Expenses{" "}
                  <b>{fmtMoney(currency, sliders.monthlyExpenses)}/mo</b>.
                  Guaranteed income from {fmtAge(sliders.retirementAge)}:{" "}
                  <b>
                    {fmtMoney(
                      currency,
                      sliders.pensionMonthly +
                        sliders.socialSecurityMonthly +
                        sliders.otherIncomeMonthly,
                    )}
                    /mo
                  </b>
                  . FI Number <b>{fmtMoney(currency, local?.fiNumber)}</b>.
                </div>

                <Gauge
                  title="Current — FI Progress"
                  formula="liquid / (25 × netAnnualExpenses)"
                  backendPct={fiMetrics?.fiProgress}
                  localPct={local?.firePct}
                  metaParts={
                    <>
                      Gap to FI: <b>{fmtMoney(currency, fiMetrics?.gapToFi)}</b>
                      . Locked pension assets ignored.
                    </>
                  }
                />

                <Gauge
                  title="Option A — Retirement-Age Progress"
                  formula="(liquid + PV(guaranteed income)) / fiNumber"
                  backendPct={fiMetrics?.retirementAgeFiProgress}
                  localPct={local?.raPct}
                  metaParts={
                    <>
                      PV today of pension income:{" "}
                      <b>
                        {fmtMoney(currency, fiMetrics?.pvGuaranteedIncomeToday)}
                      </b>{" "}
                      ({fmtYears(local?.yearsInRetirement)} of income starting
                      in {fmtYears(local?.yearsToRetirement)}). Local PV:{" "}
                      <b>{fmtMoney(currency, local?.pvToday)}</b>.
                    </>
                  }
                />

                <Gauge
                  title="Option B — Bridge Years"
                  formula="liquid / preRetirementExpenses, capped at yearsToPayout"
                  backendPct={fiMetrics?.bridgeProgress}
                  localPct={local?.bridgePct}
                  metaParts={
                    <>
                      Liquid covers <b>{fmtYears(fiMetrics?.bridgeYears, 1)}</b>{" "}
                      of full expenses (backend). Local:{" "}
                      <b>{fmtYears(local?.bridgeYears, 1)}</b>. Need{" "}
                      <b>
                        {fmtYears(
                          fiMetrics?.bridgeYearsNeeded ??
                            local?.yearsToRetirement,
                        )}
                      </b>{" "}
                      of bridge.
                    </>
                  }
                />

                <Gauge
                  title="Option C — Income Coverage"
                  formula="guaranteedMonthlyIncome / monthlyExpenses (at payout age)"
                  backendPct={fiMetrics?.incomeCoverageAtRetirement}
                  localPct={local?.covPct}
                  metaParts={
                    <>
                      <b>
                        {fmtMoney(
                          currency,
                          fiMetrics?.totalMonthlyIncome ??
                            local?.totalMonthlyIncome,
                        )}
                        /mo
                      </b>{" "}
                      guaranteed against{" "}
                      <b>{fmtMoney(currency, sliders.monthlyExpenses)}/mo</b>{" "}
                      expenses.
                    </>
                  }
                />

                {projection?.debug && (
                  <div
                    className={`rounded-lg border p-4 mt-5 ${
                      projection.debug.ownerScopedFetch
                        ? "bg-blue-50 border-blue-200"
                        : "bg-white border-gray-200"
                    }`}
                  >
                    <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3 flex items-center gap-2">
                      Resolved Inputs
                      {projection.debug.ownerScopedFetch && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-micro font-medium">
                          Owner-scoped (M2M)
                        </span>
                      )}
                    </h3>
                    <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs font-mono text-gray-700">
                      <div>
                        callerOwnerId:{" "}
                        <b className="break-all">
                          {projection.debug.callerOwnerId}
                        </b>
                      </div>
                      <div>
                        planOwnerId:{" "}
                        <b className="break-all">
                          {projection.debug.planOwnerId}
                        </b>
                      </div>
                      <div>
                        planSystemUserId:{" "}
                        <b className="break-all">
                          {projection.debug.planSystemUserId ?? "—"}
                        </b>
                      </div>
                      <div>
                        ownerScopedFetch:{" "}
                        <b>{String(projection.debug.ownerScopedFetch)}</b>
                      </div>
                      <div>
                        resolvedInputs.liquidAssets:{" "}
                        <b>
                          {fmtMoney(
                            currency,
                            projection.debug.resolvedInputs.liquidAssets,
                          )}
                        </b>
                      </div>
                      <div>
                        resolvedInputs.rentalIncomeMonthly:{" "}
                        <b>
                          {fmtMoney(
                            currency,
                            projection.debug.resolvedInputs.rentalIncomeMonthly,
                          )}
                        </b>
                      </div>
                      <div>
                        resolvedInputs.pensionConfigCount:{" "}
                        <b>
                          {projection.debug.resolvedInputs.pensionConfigCount}
                        </b>
                      </div>
                      <div>
                        resolvedInputs.cpfLifeMonthlyTotal:{" "}
                        <b>
                          {fmtMoney(
                            currency,
                            projection.debug.resolvedInputs.cpfLifeMonthlyTotal,
                          )}
                        </b>
                      </div>
                      {Object.entries(projection.debug.resolution).map(
                        ([k, v]) => (
                          <div key={k} className="col-span-2">
                            resolution.{k}: <b>{v}</b>
                          </div>
                        ),
                      )}
                    </div>
                    <p className="text-xs text-gray-500 mt-3">
                      Resolved values come from the actual cross-service
                      fetches. When `ownerScopedFetch` is true the holdings,
                      pension configs, and rental income were resolved against
                      the plan owner&apos;s SystemUser (not the viewer&apos;s).
                    </p>
                  </div>
                )}

                {lastRequestBody && (
                  <div
                    className={`rounded-lg border p-4 mt-5 ${
                      isSharedPlan
                        ? "bg-amber-50 border-amber-200"
                        : "bg-white border-gray-200"
                    }`}
                  >
                    <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3 flex items-center gap-2">
                      Last Request Body
                      {isSharedPlan && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-micro font-medium">
                          Shared plan — viewer-scoped fields are leaks
                        </span>
                      )}
                    </h3>
                    <div className="space-y-1 text-xs font-mono">
                      {Object.entries(lastRequestBody).map(([k, v]) => {
                        // Viewer-scoped fields: server overrides its
                        // owner-resolved fallback when ANY of these are
                        // present. On a shared plan they MUST be absent.
                        const isViewerScoped = [
                          "portfolioIds",
                          "monthlyContribution",
                          "rentalIncomeMonthly",
                          "currentAge",
                          "retirementAge",
                          "lifeExpectancy",
                          "liquidAssets",
                          "nonSpendableAssets",
                        ].includes(k)
                        const leak = isSharedPlan && isViewerScoped
                        return (
                          <div
                            key={k}
                            className={`flex items-start gap-2 ${
                              leak ? "text-red-700" : "text-gray-700"
                            }`}
                          >
                            <span className="font-semibold w-44 shrink-0">
                              {leak && "🚨 "}
                              {k}:
                            </span>
                            <span className="break-all">
                              {typeof v === "object"
                                ? JSON.stringify(v)
                                : String(v)}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                    {isSharedPlan && (
                      <p className="text-xs text-amber-700 mt-3">
                        Any 🚨 field overrides svc-retire&apos;s owner-scoped
                        fallback at <code>StartingStateResolver.kt</code>. On a
                        shared plan the request body should contain ONLY
                        scenario sliders + plan-rate fields — never holdings,
                        portfolio ids, contributions, or ages.
                      </p>
                    )}
                  </div>
                )}

                <div className="bg-white rounded-lg border border-gray-200 p-4 mt-5">
                  <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">
                    Diagnostics
                  </h3>
                  <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs font-mono text-gray-700">
                    <div>
                      fiNumber (backend):{" "}
                      <b>{fmtMoney(currency, fiMetrics?.fiNumber)}</b>
                    </div>
                    <div>
                      fiNumber (local):{" "}
                      <b>{fmtMoney(currency, local?.fiNumber)}</b>
                    </div>
                    <div>
                      netMonthlyExpenses (backend):{" "}
                      <b>{fmtMoney(currency, fiMetrics?.netMonthlyExpenses)}</b>
                    </div>
                    <div>
                      netMonthlyExpenses (local):{" "}
                      <b>{fmtMoney(currency, local?.netMonthlyExpenses)}</b>
                    </div>
                    <div>
                      totalMonthlyIncome (backend):{" "}
                      <b>{fmtMoney(currency, fiMetrics?.totalMonthlyIncome)}</b>
                    </div>
                    <div>
                      totalMonthlyIncome (local, ex rental):{" "}
                      <b>{fmtMoney(currency, local?.totalMonthlyIncome)}</b>
                    </div>
                    <div>
                      blendedReturnRate (backend):{" "}
                      <b>
                        {planInputs
                          ? `${(planInputs.blendedReturnRate * 100).toFixed(2)}%`
                          : "—"}
                      </b>
                    </div>
                    <div>
                      realReturn (local = equity − inflation):{" "}
                      <b>
                        {local
                          ? `${(local.realReturnRate * 100).toFixed(2)}%`
                          : "—"}
                      </b>
                    </div>
                    <div>
                      yearsToRetirement:{" "}
                      <b>{local?.yearsToRetirement ?? "—"}</b>
                    </div>
                    <div>
                      yearsInRetirement:{" "}
                      <b>{local?.yearsInRetirement ?? "—"}</b>
                    </div>
                    <div>
                      rentalIncomeMonthly (backend):{" "}
                      <b>
                        {fmtMoney(currency, planInputs?.rentalIncomeMonthly)}
                      </b>
                    </div>
                    <div>
                      nonSpendableAssets:{" "}
                      <b>{fmtMoney(currency, assets.nonSpendableAssets)}</b>
                    </div>
                  </div>
                  <p className="text-xs text-gray-500 mt-3">
                    Note: local compute treats pension+ss+other as guaranteed
                    income; backend may add derived pension income from policy
                    assets. Backend rental income is excluded from local pension
                    PV (it&apos;s continuous illiquid income, not
                    pension-shaped). Local realReturn uses equity slider only;
                    backend blends equity/cash/housing weighted by allocation.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  )
}

export default withPageAuthRequired(IndependenceDebug)
