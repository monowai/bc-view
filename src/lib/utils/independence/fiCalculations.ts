import type { FiMetrics } from "types/independence"

/**
 * Shared Financial Independence (FIRE) calculation utilities.
 * Single source of truth for FI metrics calculations across components.
 */

/**
 * Calculate FI Progress percentage.
 * @param liquidAssets Current liquid (spendable) assets
 * @param fiNumber Target FI Number (25x annual expenses)
 * @returns Progress percentage (0-100+, can exceed 100 if FI achieved)
 */
function calculateFiProgress(liquidAssets: number, fiNumber: number): number {
  if (fiNumber <= 0) return 100 // Already FI if no expenses
  return (liquidAssets / fiNumber) * 100
}

/**
 * Calculate FI Number from monthly expenses, by the 4% safe withdrawal rate
 * (25x rule).
 * @param monthlyExpenses Monthly expenses (net of income sources)
 * @returns FI Number
 */
function calculateFiNumberFromMonthly(monthlyExpenses: number): number {
  return monthlyExpenses * 12 * 25
}

/** Where someone stands against their FI number. */
export interface FiStanding {
  fiNumber: number
  /** Percent of the FI number held; above 100 once it is passed. */
  fiProgress: number
  /** What is still lacking; negative once the FI number is passed. */
  gapToFi: number
  isAchieved: boolean
}

type FiFigures = Partial<
  Pick<
    FiMetrics,
    "fiNumber" | "fiProgress" | "gapToFi" | "isFinanciallyIndependent"
  >
>

/**
 * The FI number, the progress and the gap, for every place that shows them.
 * The service's figures come first, and its 0 is a figure like any other. Only
 * one it did not send is worked out here; null when there is no FI number.
 */
export function fiStanding(
  service: FiFigures | undefined,
  held: { liquidAssets: number; netMonthlyExpenses: number },
): FiStanding
export function fiStanding(
  service: FiFigures | undefined,
  held: { liquidAssets: number; netMonthlyExpenses?: number },
): FiStanding | null
export function fiStanding(
  service: FiFigures | undefined,
  {
    liquidAssets,
    netMonthlyExpenses,
  }: { liquidAssets: number; netMonthlyExpenses?: number },
): FiStanding | null {
  const fiNumber =
    service?.fiNumber ??
    (netMonthlyExpenses === undefined
      ? null
      : calculateFiNumberFromMonthly(netMonthlyExpenses))
  if (fiNumber === null) return null
  const fiProgress =
    service?.fiProgress ?? calculateFiProgress(liquidAssets, fiNumber)
  return {
    fiNumber,
    fiProgress,
    gapToFi: service?.gapToFi ?? fiNumber - liquidAssets,
    isAchieved: service?.isFinanciallyIndependent ?? fiProgress >= 100,
  }
}

/**
 * Calculate years to target age.
 * @param currentAge Current age
 * @param targetAge Target age (retirement or FI achievement)
 * @returns Years to target, or null if invalid inputs
 */
export function calculateYearsToTarget(
  currentAge: number | undefined,
  targetAge: number | undefined,
): number | null {
  if (
    currentAge === undefined ||
    targetAge === undefined ||
    targetAge <= currentAge
  ) {
    return null
  }
  return targetAge - currentAge
}

/**
 * The whole years until independence, or null when not known: also when they
 * contradict `fiAge`, the age the same page names. That age is null when
 * independence is never reached, and undefined when there is none to compare.
 */
export function yearsAgreeing(
  years: number | null | undefined,
  currentAge: number | undefined,
  fiAge: number | null | undefined,
): number | null {
  if (years == null) return null
  const whole = Math.round(years)
  if (fiAge === undefined || currentAge == null) return whole
  return currentAge + whole === fiAge ? whole : null
}

/**
 * The monthly income that lowers the expenses to what the portfolio must pay.
 * An older svc-retire answers only all income, also what starts later: null,
 * not known, where that does not lead from the expenses to the net need.
 */
export function incomePaidNow(
  { incomeInPaymentMonthly, totalMonthlyIncome, netMonthlyExpenses }: FiMetrics,
  monthlyExpenses: number | undefined,
): number | null {
  if (incomeInPaymentMonthly != null) return incomeInPaymentMonthly
  if (monthlyExpenses === undefined) return totalMonthlyIncome
  const net = Math.max(0, monthlyExpenses - totalMonthlyIncome)
  return Math.abs(net - netMonthlyExpenses) < 1 ? totalMonthlyIncome : null
}
