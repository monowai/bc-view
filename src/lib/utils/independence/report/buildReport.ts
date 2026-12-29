import type {
  Finding,
  MonteCarloResult,
  RetirementPlan,
  RetirementProjection,
} from "types/independence"
import type { ScenarioState } from "@components/features/independence/scenario/types"
import { planNotes } from "../planNotes"
import {
  propertyNotes,
  propertySaleSentence,
  propertySales,
} from "../propertySales"
import {
  FIRE_LENS_CODES,
  REPORT_TEMPLATE_VERSION,
  findingPhrase,
  phrases,
  isFindingCode,
} from "./reportPhrases"

/**
 * Pure builder for the Independence analysis report.
 *
 * Takes the DTOs the plan page already holds and returns a ReportModel: every
 * string the report prints, already formatted, in section order. No fetch,
 * no clock, no randomness — same inputs, same model, byte for byte. Charts
 * are rendered by the existing components straight from the projection; this
 * model carries the narrative and the numbers around them.
 *
 * Spec: bc-claude/INDEPENDENCE_REPORT.md.
 */

/** svc-retire serialises absent optionals as JSON `null`; treat both as unset. */
export function has<T>(v: T | null | undefined): v is T {
  return v !== null && v !== undefined
}

export interface ReportAges {
  /** Absent until the owner sets a date of birth; the cover prints a dash. */
  currentAge?: number
  /** Absent until the owner sets one; printed as not set. */
  retirementAge?: number
  lifeExpectancy: number
}

export interface BuildReportInput {
  plan: RetirementPlan
  projection: RetirementProjection
  mc: MonteCarloResult | null
  ages: ReportAges
  /** The owner's choice never to sell property for want of money. */
  neverSell: boolean
  /** Display symbol, e.g. "S$". */
  currencySymbol: string
  /** Set when the figures are those of a what-if, not of the saved plan. */
  whatIf?: Pick<ScenarioState, "liquidAssets">
  /** Seed sent with the Monte Carlo request; printed so a reader can re-run it. */
  seed?: number
}

export interface ReportKpi {
  label: string
  value: string
  caption: string
}

export interface ReportFinding extends Finding {
  /** "FIRE lens" when the finding only matters under a FIRE strategy. */
  tag?: string
  /** Report-side gloss from the phrase catalogue, if the code has one. */
  gloss?: string
}

export interface ReportRow {
  label: string
  value: string
}

export interface ReportModel {
  cover: {
    title: string
    planName: string
    asOfDate: string
    currency: string
    valueBasis: string
    strategy: string
    ageLine: string
    /** Null for the saved plan. */
    whatIf: string | null
  }
  verdict: {
    headline: string
    detail: string
    kpis: ReportKpi[]
    sentence: string
  }
  standing: { sentence: string | null }
  journey: { milestones: string[] }
  stress: {
    seed: number | null
    sentence: string
    depletionLine: string | null
    parameters: ReportRow[]
  } | null
  insights: {
    findings: ReportFinding[]
    warnings: string[]
    empty: string | null
  }
  assumptions: ReportRow[]
  footer: { line: string; disclaimer: string; templateVersion: string }
}

const VALUE_BASIS_TEXT: Record<string, string> = {
  NOMINAL_FUTURE: "future money",
  TODAY: "today's money",
  REAL_TODAY: "today's money",
}

/** Locale pinned: a report must format the same on every machine. */
export function money(value: number, symbol: string): string {
  const rounded = Math.round(value)
  const sign = rounded < 0 ? "-" : ""
  return `${sign}${symbol}${Math.abs(rounded).toLocaleString("en-US")}`
}

/** Short form for KPI tiles only: S$2.1m / S$980k. */
export function moneyShort(value: number, symbol: string): string {
  const abs = Math.abs(value)
  const sign = value < 0 ? "-" : ""
  if (abs >= 1_000_000)
    return `${sign}${symbol}${(abs / 1_000_000).toFixed(1)}m`
  if (abs >= 10_000) return `${sign}${symbol}${Math.round(abs / 1_000)}k`
  return money(value, symbol)
}

export function percent(value: number, decimals = 0): string {
  return `${value.toFixed(decimals)}%`
}

function signedPercent(value: number): string {
  const p = percent(Math.abs(value))
  if (value > 0) return `+${p}`
  if (value < 0) return `-${p}`
  return p
}

interface WealthPoint {
  age: number
  totalWealth: number
}

function peakWealth(projection: RetirementProjection): WealthPoint | null {
  const points: WealthPoint[] = []
  for (const row of projection.accumulationProjections ?? []) {
    points.push({ age: row.age, totalWealth: row.totalWealth })
  }
  for (const row of projection.yearlyProjections ?? []) {
    if (has(row.age)) {
      points.push({ age: row.age, totalWealth: row.totalWealth ?? 0 })
    }
  }
  let peak: WealthPoint | null = null
  for (const p of points) {
    if (peak === null || p.totalWealth > peak.totalWealth) peak = p
  }
  return peak
}

const retirementAgeText = (ages: ReportAges): string =>
  has(ages.retirementAge) ? `${ages.retirementAge}` : "not set"

function buildVerdict(
  input: BuildReportInput,
  sym: string,
): ReportModel["verdict"] {
  const { projection, mc, ages } = input
  const first = projection.findings?.[0]
  const lifeExpectancy = String(ages.lifeExpectancy)
  const liquidAtRetirement =
    projection.preRetirementAccumulation?.liquidAssetsAtRetirement ??
    projection.liquidAssets
  const sustainable = projection.sustainableMonthlyExpense
  const adjustment = projection.expenseAdjustmentPercent

  const kpis: ReportKpi[] = [
    {
      label: "Liquid wealth at independence",
      value: moneyShort(liquidAtRetirement, sym),
      caption: has(ages.retirementAge)
        ? phrases.KPI_AT_AGE({ age: String(ages.retirementAge) })
        : "",
    },
    {
      label: "Sustainable monthly spend",
      value: has(sustainable) ? money(sustainable, sym) : "—",
      caption: has(adjustment)
        ? phrases.KPI_VS_PLANNED({
            delta: signedPercent(adjustment),
            planned: money(projection.monthlyExpenses, sym),
          })
        : "",
    },
    {
      label: "Money lasts until",
      value: has(projection.depletionAge)
        ? String(projection.depletionAge)
        : `${ages.lifeExpectancy}+`,
      caption: has(projection.depletionAge)
        ? phrases.KPI_RUNWAY({
            years: String(Math.round(projection.runwayYears)),
          })
        : phrases.KPI_BEYOND_HORIZON({ lifeExpectancy }),
    },
    {
      label: "Stress-test success",
      value: mc ? percent(mc.successRate) : "—",
      caption: mc
        ? phrases.KPI_MC_RUNS({
            iterations: mc.iterations.toLocaleString("en-US"),
            seed: has(input.seed) ? String(input.seed) : "—",
          })
        : phrases.KPI_NOT_RUN(),
    },
  ]

  let sentence: string
  if (has(projection.depletionAge)) {
    sentence = phrases.VERDICT_SHORTFALL({
      depletionAge: String(projection.depletionAge),
      shortfallYears: String(
        Math.max(0, ages.lifeExpectancy - projection.depletionAge),
      ),
      lifeExpectancy,
      sustainableMonthlyExpense: has(sustainable)
        ? money(sustainable, sym)
        : "—",
      adjustmentPercent: has(adjustment) ? percent(Math.abs(adjustment)) : "—",
      // expenseAdjustmentPercent is signed: negative = cut, positive = room.
      adjustmentDirection:
        has(adjustment) && adjustment > 0 ? "above" : "below",
    })
  } else if (mc) {
    sentence = phrases.VERDICT_FUNDED({
      lifeExpectancy,
      terminalP50: money(mc.terminalBalancePercentiles.p50, sym),
    })
  } else {
    sentence = phrases.VERDICT_FUNDED_NO_MC({ lifeExpectancy })
  }

  return {
    headline: first?.title ?? "",
    detail: first?.detail ?? "",
    kpis,
    sentence: [sentence, ...propertyNotes(projection, input.neverSell)].join(
      " ",
    ),
  }
}

function buildStanding(
  projection: RetirementProjection,
  ages: ReportAges,
  sym: string,
): string | null {
  const fi = projection.fiMetrics
  if (!fi) return null
  // Behind-plan holders can carry a negative fiProgress; report 0%, not -N%.
  const fiProgress = percent(Math.max(0, fi.fiProgress))
  const fiNumber = money(fi.fiNumber, sym)
  const coast = projection.findings?.some((f) => f.code === "COAST_FI_REACHED")
  if (coast && has(ages.retirementAge)) {
    return phrases.STANDING_COAST({
      fiProgress,
      fiNumber,
      retirementAge: String(ages.retirementAge),
    })
  }
  if (has(projection.fiAchievementAge)) {
    return phrases.STANDING_PROGRESS({
      fiProgress,
      fiNumber,
      fiAchievementAge: String(projection.fiAchievementAge),
    })
  }
  return phrases.STANDING_PROGRESS_NO_AGE({ fiProgress, fiNumber })
}

function buildMilestones(
  projection: RetirementProjection,
  sym: string,
): string[] {
  const out: string[] = []
  if (has(projection.fiAchievementAge)) {
    out.push(
      phrases.MILESTONE_FI_AGE({ age: String(projection.fiAchievementAge) }),
    )
  }
  out.push(...propertySales(projection).map(propertySaleSentence))
  if (has(projection.cpfLifeAge)) {
    out.push(phrases.MILESTONE_CPF_LIFE({ age: String(projection.cpfLifeAge) }))
  }
  const peak = peakWealth(projection)
  if (peak) {
    out.push(
      phrases.MILESTONE_PEAK_WEALTH({
        amount: money(peak.totalWealth, sym),
        age: String(peak.age),
      }),
    )
  }
  return out
}

export function buildStress(
  mc: MonteCarloResult | null,
  seed: number | null,
  ages: ReportAges,
  sym: string,
): ReportModel["stress"] {
  if (!mc) return null
  const lifeExpectancy = String(ages.lifeExpectancy)
  const p = mc.parameters
  return {
    seed,
    sentence: phrases.STRESS_SUMMARY({
      successRate: percent(mc.successRate),
      iterations: mc.iterations.toLocaleString("en-US"),
      lifeExpectancy,
      terminalP10: money(mc.terminalBalancePercentiles.p10, sym),
      terminalP50: money(mc.terminalBalancePercentiles.p50, sym),
    }),
    depletionLine:
      mc.depletionAgeDistribution.depletedCount === 0
        ? phrases.STRESS_NO_DEPLETION({ lifeExpectancy })
        : null,
    parameters: [
      {
        label: "Expected return",
        value: percent(p.blendedReturnRate * 100, 1),
      },
      { label: "Volatility", value: percent(p.blendedVolatility * 100, 1) },
      { label: "Inflation", value: percent(p.inflationRate * 100, 1) },
      { label: "Iterations", value: mc.iterations.toLocaleString("en-US") },
      { label: "Seed", value: seed === null ? "—" : String(seed) },
    ],
  }
}

export function buildInsights(
  projection: RetirementProjection,
): ReportModel["insights"] {
  // Unresolved strategy reads as FIRE, matching defaultStrategyView.
  const strategy =
    projection.effectiveStrategy ?? projection.primaryStrategy ?? "FIRE"
  const notFire = strategy !== "FIRE"
  const findings: ReportFinding[] = (projection.findings ?? []).map((f) => {
    const out: ReportFinding = { ...f }
    if (notFire && FIRE_LENS_CODES.has(f.code)) out.tag = "FIRE lens"
    const gloss = isFindingCode(f.code) ? findingPhrase(f.code) : undefined
    if (gloss) out.gloss = gloss
    return out
  })
  const warnings = planNotes(projection)
  return {
    findings,
    warnings,
    empty: findings.length === 0 ? phrases.INSIGHTS_EMPTY() : null,
  }
}

function scenarioText(
  { liquidAssetsWhatIf }: RetirementProjection,
  whatIf: BuildReportInput["whatIf"],
  sym: string,
): string {
  if (!whatIf) return phrases.SCENARIO_NONE()
  if (whatIf.liquidAssets === null || !liquidAssetsWhatIf) {
    return phrases.SCENARIO_WHAT_IF()
  }
  const liquid = phrases.SCENARIO_LIQUID_ASSETS({
    asked: money(whatIf.liquidAssets, sym),
    held: money(liquidAssetsWhatIf.actual, sym),
  })
  return `${phrases.SCENARIO_WHAT_IF()} ${liquid}`
}

function buildAssumptions(
  projection: RetirementProjection,
  ages: ReportAges,
  sym: string,
  scenario: string,
): ReportRow[] {
  const inputs = projection.planInputs
  const rows: ReportRow[] = []
  if (inputs) {
    rows.push(
      {
        label: "Expected return",
        value: percent(inputs.blendedReturnRate * 100, 1),
      },
      { label: "Inflation", value: percent(inputs.inflationRate * 100, 1) },
    )
  }
  rows.push({
    label: "Housing return",
    value: percent(projection.housingReturnRate * 100, 1),
  })
  if (has(projection.liquidationThresholdPercent)) {
    rows.push({
      label: "Liquidation threshold",
      value: `${projection.liquidationThresholdPercent}% of liquid at ${has(ages.retirementAge) ? ages.retirementAge : "independence"}`,
    })
  }
  rows.push(
    { label: "Independence age", value: retirementAgeText(ages) },
    { label: "Planning horizon", value: `age ${ages.lifeExpectancy}` },
  )
  if (inputs) {
    rows.push({
      label: "Monthly contribution",
      value: money(inputs.monthlyContribution, sym),
    })
  }
  rows.push({
    label: "Planned monthly expenses",
    value: money(projection.monthlyExpenses, sym),
  })
  if (
    projection.planCurrency &&
    projection.planCurrency !== projection.currency &&
    has(projection.displayFxRate)
  ) {
    rows.push({
      label: `FX ${projection.planCurrency} → ${projection.currency}`,
      value: projection.displayFxRate.toFixed(4),
    })
  }
  rows.push({ label: "Scenario", value: scenario })
  return rows
}

export function buildReport(input: BuildReportInput): ReportModel {
  const { plan, projection, mc, ages, whatIf, currencySymbol: sym } = input
  const scenario = scenarioText(projection, whatIf, sym)
  const seed = mc && has(input.seed) ? input.seed : null
  return {
    cover: {
      title: "Independence analysis",
      planName: plan.name,
      asOfDate: projection.asOfDate,
      currency: projection.currency,
      valueBasis:
        VALUE_BASIS_TEXT[projection.valueBasis?.balanceBasis ?? ""] ??
        "today's money",
      strategy:
        projection.effectiveStrategy ?? projection.primaryStrategy ?? "",
      ageLine: phrases.AGE_LINE({
        currentAge: !has(ages.currentAge) ? "—" : String(ages.currentAge),
        lifeExpectancy: String(ages.lifeExpectancy),
        retirementAge: retirementAgeText(ages),
      }),
      whatIf: whatIf ? scenario : null,
    },
    verdict: buildVerdict(input, sym),
    standing: { sentence: buildStanding(projection, ages, sym) },
    journey: { milestones: buildMilestones(projection, sym) },
    stress: buildStress(mc, seed, ages, sym),
    insights: buildInsights(projection),
    assumptions: buildAssumptions(projection, ages, sym, scenario),
    footer: {
      line: phrases.FOOTER({
        planName: plan.name,
        asOfDate: projection.asOfDate,
        templateVersion: REPORT_TEMPLATE_VERSION,
      }),
      disclaimer: phrases.DISCLAIMER(),
      templateVersion: REPORT_TEMPLATE_VERSION,
    },
  }
}
