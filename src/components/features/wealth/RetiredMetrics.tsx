import React from "react"
import type { DrawBand, DrawStatus, MonteCarloResult } from "types/independence"
import { usePrivacyMode } from "@hooks/usePrivacyMode"
import { moneyLastsTo } from "@lib/independence/retiredMetrics"
import type { RetiredBasis } from "@lib/independence/retiredBasis"
import {
  MONTHS_PER_YEAR,
  type SpendSummary,
  monthStart,
} from "@lib/independence/spendSummary"
import { badMarketsLabel } from "@lib/independence/messages"

/** One cell of the dashboard's metric row; shared with the saving-phase row. */
export const METRIC_CLS = "px-4 first:pl-0 lg:last:pr-0"
const LABEL_CLS = "text-xs font-medium text-gray-500 mb-1"
const VALUE_CLS = "text-2xl font-bold tabular-nums text-gray-900"
const NOTE_CLS = "text-xs text-gray-500 mt-2"
const MUTED_VALUE = <span className="text-2xl font-bold text-gray-500">—</span>
const HIDDEN_VALUE = (
  <span className="text-2xl font-bold text-gray-500">****</span>
)
const SIMULATING = <p className={NOTE_CLS}>Simulating…</p>
const SIMULATION_FAILED = (
  <p className="text-xs text-loss mt-2">Simulation unavailable</p>
)

type JudgedBand = Exclude<DrawBand, "NONE">

const BAND_TEXT: Record<JudgedBand, string> = {
  UNDER: "Under plan",
  ON_TRACK: "On track",
  OVER: "Over plan",
}

const BAND_CLS: Record<JudgedBand, string> = {
  UNDER: "text-wealth-600",
  ON_TRACK: "text-gain",
  OVER: "text-loss",
}

/** "Mar" for a `YYYY-MM` month. */
const shortMonth = (month: string): string =>
  monthStart(month).toLocaleString("en-US", { month: "short" })

/** "Spend Since Oct"; "Spend This Year" when the window opens in January or is unknown. */
const spendTitle = (status: DrawStatus | null | undefined): string =>
  status && !status.fromMonth.endsWith("-01")
    ? `Spend Since ${shortMonth(status.fromMonth)}`
    : "Spend This Year"

/**
 * svc-retire's verdict on spend against budget over the recorded months.
 * Undefined is a phase alone, which has none; null is a journey projection
 * that sent none.
 */
function SpendAgainstBudget({
  status,
}: {
  status: DrawStatus | null | undefined
}): React.ReactElement {
  if (status === undefined) {
    return (
      <>
        {MUTED_VALUE}
        <p className={NOTE_CLS}>Draw status needs a journey</p>
      </>
    )
  }
  if (status === null) return MUTED_VALUE
  if (status.band === "NONE") {
    return (
      <>
        {MUTED_VALUE}
        <p className={NOTE_CLS}>
          {status.monthsRecorded === 0
            ? `No spend recorded since ${shortMonth(status.fromMonth)}`
            : "No planned draw this year"}
        </p>
      </>
    )
  }
  return (
    <>
      {status.percentOfBudget === undefined ? (
        MUTED_VALUE
      ) : (
        <div className="flex items-baseline gap-2">
          <span className={VALUE_CLS}>
            {Math.round(status.percentOfBudget)}%
          </span>
          <span className="text-sm text-gray-500">of budget</span>
        </div>
      )}
      <p className={`text-xs font-medium mt-2 ${BAND_CLS[status.band]}`}>
        {BAND_TEXT[status.band]}
      </p>
      <p className="text-xs text-gray-500">
        {status.monthsRecorded === 1
          ? "1 month recorded"
          : `${status.monthsRecorded} months recorded`}
      </p>
    </>
  )
}

interface RetiredMetricsProps {
  /** The journey, or the lone phase, the cards report on. */
  basis: RetiredBasis
  /** Net amount drawn from investments in the last 30 days. */
  drawnLastMonth: number | undefined
  /** Net amount drawn from investments in the last 12 months. */
  drawnLastYear: number | undefined
  monteCarlo: MonteCarloResult | null
  monteCarloLoading: boolean
  /** The Monte Carlo run failed. */
  monteCarloUnavailable: boolean
  currencySymbol: string
  /** Recorded monthly spend over the last 12 months; null until any is recorded. */
  spend: SpendSummary | null
  onLogSpend: () => void
  /** The spend log failed to load. */
  spendUnavailable: boolean
  /** The spend log's currency when it is not both the budget's and the basis's, so it cannot be compared. */
  spendOtherCurrency: string | null
}

function Bar({
  percent,
  className,
}: {
  percent: number
  className: string
}): React.ReactElement {
  return (
    <div className="mt-2 bg-gray-100 rounded-full h-1.5">
      <div
        className={`h-1.5 rounded-full transition-all ${className}`}
        style={{ width: `${Math.min(Math.max(percent, 0), 100)}%` }}
      />
    </div>
  )
}

/**
 * Drawdown-phase cards for a plan owner past retirement age: how fast the
 * pot is being drawn, against plan, and how long it lasts.
 */
export default function RetiredMetrics({
  basis,
  drawnLastMonth,
  drawnLastYear,
  monteCarlo,
  monteCarloLoading,
  monteCarloUnavailable,
  currencySymbol,
  spend,
  onLogSpend,
  spendUnavailable,
  spendOtherCurrency,
}: RetiredMetricsProps): React.ReactElement {
  const { hideValues } = usePrivacyMode()
  const money = (n: number): string =>
    `${currencySymbol}${Math.round(n).toLocaleString()}`

  const planned = basis.plannedAnnualDraw
  const lastsTo = monteCarlo ? moneyLastsTo(monteCarlo.yearlyBands) : null
  const simulationNote = monteCarloLoading
    ? SIMULATING
    : monteCarloUnavailable && SIMULATION_FAILED
  const lifeExpectancy = basis.lifeExpectancy
  const beyondPlan = lifeExpectancy ? `${lifeExpectancy}+` : "Lasts the plan"
  const stillLasts = lifeExpectancy
    ? `still lasts past age ${lifeExpectancy}`
    : "still lasts the whole plan"

  return (
    <div className="grid grid-cols-1 gap-y-4 sm:grid-cols-2 lg:grid-cols-3 lg:divide-x lg:divide-gray-100">
      <div className={METRIC_CLS}>
        <p className={LABEL_CLS}>{spendTitle(basis.drawStatus)}</p>
        {hideValues ? (
          HIDDEN_VALUE
        ) : (
          <SpendAgainstBudget status={basis.drawStatus} />
        )}
      </div>

      <div className={METRIC_CLS}>
        <div className="flex items-baseline justify-between">
          <p className={LABEL_CLS}>
            {spend ? "Spend vs Budget" : "Drawn vs Plan"}
          </p>
          <button
            type="button"
            onClick={onLogSpend}
            className="rounded-sm text-xs text-wealth-600 hover:text-wealth-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-wealth-500"
          >
            Log spend
          </button>
        </div>
        {spendUnavailable && !hideValues && (
          <p className="text-xs text-loss mb-1">
            Spend log unavailable — showing investment sales
          </p>
        )}
        {spendOtherCurrency && !hideValues && (
          <p className="text-xs text-gray-500 mb-1">
            Spend is logged in {spendOtherCurrency} — showing investment sales
          </p>
        )}
        {hideValues ? (
          HIDDEN_VALUE
        ) : spend ? (
          <>
            <div className="flex items-baseline gap-2">
              <span className={VALUE_CLS}>{money(spend.actual)}</span>
              <span className="text-sm text-gray-500">
                / {money(spend.budget)}
              </span>
            </div>
            <Bar
              percent={
                spend.budget > 0 ? (spend.actual / spend.budget) * 100 : 0
              }
              className={
                spend.actual > spend.budget ? "bg-loss" : "bg-independence-500"
              }
            />
            <p className={NOTE_CLS}>
              {spend.monthsEntered === 1
                ? "1 month recorded"
                : `${spend.monthsEntered} months recorded`}
              {spend.monthsEstimated > 0 &&
                ` (${spend.monthsEstimated} estimated)`}
            </p>
          </>
        ) : drawnLastYear === undefined ? (
          MUTED_VALUE
        ) : (
          <>
            <div className="flex items-baseline gap-2">
              <span className={VALUE_CLS}>{money(drawnLastYear)}</span>
              {planned !== undefined && (
                <span className="text-sm text-gray-500">
                  / {money(planned)}
                </span>
              )}
            </div>
            <Bar
              percent={
                planned !== undefined && planned > 0
                  ? (drawnLastYear / planned) * 100
                  : 0
              }
              className="bg-independence-500"
            />
            {drawnLastMonth !== undefined && (
              <p className={NOTE_CLS}>
                Last 30 days: {money(drawnLastMonth)}
                {planned !== undefined &&
                  ` of ${money(planned / MONTHS_PER_YEAR)}`}
              </p>
            )}
          </>
        )}
      </div>

      <div className={METRIC_CLS}>
        <p className={LABEL_CLS}>Money Lasts To</p>
        {hideValues ? (
          HIDDEN_VALUE
        ) : lastsTo ? (
          <>
            <div className="flex items-baseline gap-2">
              <span className={VALUE_CLS}>{lastsTo.median ?? beyondPlan}</span>
              {lastsTo.median != null && (
                <span className="text-sm text-gray-500">years old</span>
              )}
            </div>
            <p className={NOTE_CLS}>
              {badMarketsLabel}:{" "}
              {lastsTo.badCase != null
                ? `runs out at age ${lastsTo.badCase}`
                : stillLasts}
            </p>
          </>
        ) : (
          <>
            {MUTED_VALUE}
            {simulationNote}
          </>
        )}
      </div>
    </div>
  )
}
