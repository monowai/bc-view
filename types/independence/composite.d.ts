import type { LeftOut } from "types/beancounter"
import type { HeadlineMetric } from "./plan"
import type { IncomeBreakdown, PropertySale, UnreachedSale } from "./projection"

// ============ Composite Projection Types ============
export interface CompositePhase {
  planId: string
  fromAge: number
  toAge?: number
}

export interface CompositeProjectionRequest {
  displayCurrency: string
  phases: CompositePhase[]
  /** Optional work scenario ID — overrides persisted/current scenario */
  workScenarioId?: string
  /**
   * Whether property is kept from sale when money runs short, for this
   * request only. Left out, svc-retire uses the journey's stored choice.
   */
  neverSellIlliquid?: boolean
}

export interface CompositeYearlyProjection {
  year: number
  age: number
  planId: string
  planName: string
  startingBalance: number
  investmentReturns: number
  income: number
  expenses: number
  /**
   * What a working year saves of its {@link income}, within
   * {@link endingBalance}. Absent from an older svc-retire.
   */
  contribution?: number
  endingBalance: number
  nonSpendableValue: number
  /** Real-estate / housing portion of nonSpendableValue. */
  housingValue?: number
  /** CPF MA portion of nonSpendableValue. Locked. */
  cpfNonLiquidValue?: number
  /** CPF LIFE annuity principal portion of nonSpendableValue. Locked. */
  annuitizedValue?: number
  totalWealth: number
  currency: string
  incomeBreakdown?: IncomeBreakdown
  /** True on the year non-spendable assets were sold into the liquid balance. */
  propertyLiquidated?: boolean
  /** The year's sales, empty without one. Absent from an older svc-retire. */
  propertySales?: PropertySale[]
}

/**
 * Where the rates a phase actually ran on came from.
 *
 * `MIXED` means the journey states some of them and the stage supplies the
 * rest — the case a client-side comparison of the two rate sets gets wrong,
 * which is why provenance is read from this echo and never re-derived.
 */
export type AssumptionSource = "JOURNEY" | "STAGE" | "MIXED"

/**
 * The effective assumptions one phase was projected with, echoed back by
 * svc-retire. Rates are decimal **fractions** (0.07 = 7%) and are non-null on
 * the wire — the engine ran on a concrete number for each.
 */
export interface PhaseAssumptions {
  source: AssumptionSource
  cashReturnRate: number
  equityReturnRate: number
  housingReturnRate: number
  inflationRate: number
  feeRate: number
  investmentTaxRate: number
}

export interface CompositePhaseInfo {
  planId: string
  planName: string
  fromAge: number
  toAge: number
  expensesCurrency: string
  /**
   * Always sent by svc-retire (#284); optional only to spare fixtures written
   * before the echo existed.
   */
  assumptions?: PhaseAssumptions
}

export interface CompositeProjectionResult {
  /**
   * Assets this journey still earns rent from, keyed by assetId, monthly and
   * net of tax in {@link displayCurrency} — svc-retire converts each phase's
   * figure before unioning them, so label it with the projection's display
   * currency, never the asset config's own `rentalCurrency`. Already scoped
   * to the journey's liquidations and exclusions — read it rather than
   * filtering account-wide asset configs, which know nothing of journeys.
   * Absent on responses predating the echo.
   */
  rentalIncomeByAsset?: Record<string, number>
  asOfDate: string
  displayCurrency: string
  phases: CompositePhaseInfo[]
  /**
   * Everything owned today, the pension scheme's locked accounts included.
   * Absent from an older svc-retire.
   */
  totalWealth?: number | null
  /** {@link totalWealth} without the pension scheme's locked accounts. */
  totalAssets: number
  liquidAssets: number
  runwayYears: number
  depletionAge?: number
  isSustainable: boolean
  yearlyProjections: CompositeYearlyProjection[]
  warnings: string[]
  /**
   * Holdings the figures were worked out without, as their value is not known.
   * Absent from an older svc-retire.
   */
  leftOut?: LeftOut[]
  /** Absent from an older svc-retire. */
  unreachedSales?: UnreachedSale[]
  /** Pre-retirement accumulation rows (currentAge → firstPhaseAge-1). Empty when already retired. */
  accumulationProjections?: CompositeYearlyProjection[]
  /** Phase-weighted FI number (25× duration-weighted annual net spend), display currency. Portfolio-only (SS excluded). */
  fiNumber?: number
  /**
   * First age whose year opens with {@link fiNumber}, risen with prices since
   * today; null when it is never reached. Absent from an older svc-retire.
   */
  fiAchievementAge?: number | null
  /** The rate {@link fiNumber} rises by for that, as a fraction. */
  fiInflationRate?: number | null
  /** Years until {@link fiAchievementAge}. Absent from an older svc-retire. */
  realYearsToFi?: number | null
  /** Progress toward fiNumber as %; unclamped (can exceed 100). */
  fiProgress?: number
  /** fiNumber less liquidAssets, display currency; negative once FI is reached. */
  gapToFi?: number
  /**
   * Monthly contribution as a percent (0 to 100) of the current work
   * scenario's gross working income. Absent when not working or not saving.
   */
  savingsRate?: number
  /**
   * Combined FI including guaranteed income: (liquid + pvGuaranteedIncomeToday) / fiNumber × 100,
   * unclamped. Lets the FI bar stack portfolio + Social Security. Null when no phase carries SS.
   */
  retirementAgeFiProgress?: number
  /** Present value today of the Social Security stream (first non-zero-SS phase). Null when no SS. */
  pvGuaranteedIncomeToday?: number
  /**
   * Current age used to build this projection, resolved server-side from
   * the plan owner's settings (year + month of birth aware). Authoritative
   * echo — bc-view must prefer this over any client-derived age once a
   * projection has landed (bc-view #1144).
   */
  currentAge?: number
  /**
   * Owner's resolved retirement age: the age on the date they retired, else
   * their target independence age. `currentAge >= retirementAge` means the
   * owner is drawing down.
   */
  retirementAge?: number
  /**
   * A retired owner's planned draw on the liquid pot this year (expenses less
   * cashflow income), display currency. Absent when not retired.
   */
  plannedAnnualDraw?: number
  /**
   * Journey-level target ending balance (svc-retire#282), resolved
   * (`journey.targetBalance ?? stage.targetBalance`) and already converted
   * to {@link displayCurrency} by the backend. Absent when neither the
   * journey nor any phase states one — render nothing in that case, don't
   * default to 0.
   */
  targetBalance?: number
  /**
   * Last phase's ending liquid balance minus {@link targetBalance}, already
   * converted to {@link displayCurrency}. Negative means a deficit. Only
   * meaningful — and only ever sent — alongside {@link targetBalance}.
   */
  surplusOrDeficit?: number
  /** Age at which non-spendable assets are sold; absent when they never are. */
  liquidationAge?: number
  /** Liquid balance just before that sale, display currency; absent when never sold. */
  liquidBalanceAtLiquidation?: number
  /**
   * Monthly contribution the pre-retirement accumulation ran on, display
   * currency. Absent once the first phase has started: nothing is being
   * accumulated.
   */
  monthlyContribution?: number
  /**
   * Non-spendable value (property plus locked balances) the journey carried
   * into its first phase, display currency.
   */
  nonSpendableAtRetirement?: number
  /**
   * Headline metric of the journey's first phase plan: the owner's pinned
   * choice, else the default for the plan's effective strategy.
   */
  effectiveHeadlineMetric?: HeadlineMetric
  /**
   * A retired owner's spend against budget since the retirement month (or
   * January), judged by svc-retire from the spend log. Sent by
   * `POST /composite/projection` only. Null or absent when not retired, or
   * when the spend budget or its FX could not be had (then `warnings` says
   * which).
   */
  drawStatus?: DrawStatus | null
}

/**
 * How the recorded months' spend compares with their budget: more than 120%
 * is OVER, less than 80% UNDER. NONE when no spend is recorded in the window,
 * or nothing is planned.
 */
export type DrawBand = "UNDER" | "ON_TRACK" | "OVER" | "NONE"

/**
 * A retired owner's spend this year against budget, display currency. Only
 * recorded months count. The newer fields are optional until every
 * svc-retire sends them.
 */
export interface DrawStatus {
  year: number
  /** `YYYY-MM`: January, or the month the owner retired if that was this year. */
  fromMonth: string
  plannedAnnualDraw: number
  /** Months in the window with spend recorded. */
  monthsRecorded: number
  /** The recorded months' actual spend. */
  spent?: number
  /** The recorded months' budget. */
  budget?: number
  /** {@link spent} as a percentage of {@link budget}, 1dp; zero when nothing is recorded. */
  percentOfBudget?: number
  band: DrawBand
}

export interface CompositeScenarioResult {
  name: string
  description: string
  projection: CompositeProjectionResult
}

export interface CompositeScenarioComparison {
  scenarios: CompositeScenarioResult[]
}
