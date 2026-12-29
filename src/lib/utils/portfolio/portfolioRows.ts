import type {
  LeftOut,
  NetWorth,
  NetWorthPortfolio,
  Portfolio,
} from "types/beancounter"
import { convertAt } from "@lib/currency"
import { lessKnown, percentOf } from "@lib/known"
import {
  changeLeftOut,
  knownTotal,
  leavesOutDebt,
  mergeLeftOut,
  namedOnly,
  valueLeftOut,
  withoutKnownCost,
} from "@lib/leftOut"
import {
  portfolioChange,
  portfolioChangedValue,
  portfolioIrr,
  portfolioValue,
} from "@lib/portfolio/portfolioFigures"

/** A portfolio of the list, its amounts in the display currency. */
export interface PortfolioRow {
  portfolio: Portfolio
  value: number | null
  gain: number | null
  /** What `gain` is measured on: not a balance restated that day. */
  changedValue: number | null
  /** `gain` in percent of what it is measured on, before it. */
  gainPercent: number | null
  irr: number | null
  /** What the figures do not count. */
  leftOut: LeftOut[]
  /** What the row takes out of a total: holdings, or the portfolio itself. */
  outOfTotal: LeftOut[]
}

export interface PortfoliosTotal {
  value: number | null
  leftOut: LeftOut[]
  gain: number | null
  gainPercent: number | null
  /** What the change leaves out, unless the value beside it says so. */
  gainLeftOut: LeftOut[]
}

const changePercent = (
  gain: number | null,
  changedValue: number | null,
): number | null => percentOf(gain, lessKnown(changedValue, gain))

/** A portfolio with no figure to show, as what a total leaves out. */
const asLeftOut = (
  { id, code, name }: Portfolio,
  reason: LeftOut["reason"],
  debt = false,
): LeftOut => ({ assetId: id, code, name, reason, debt })

/** What the change on the day of a row leaves out, and its value does not. */
export const rowChangeLeftOut = (leftOut: LeftOut[]): LeftOut[] =>
  leavesOutDebt(leftOut) ? [] : changeLeftOut(withoutKnownCost(leftOut))

/**
 * The row of `portfolio` by its last valuation, converted at `rate`: not known
 * without one. Without a value, the holdings it lacks say why; without a rate,
 * or a reason, the portfolio is named.
 */
export function storedRow(
  portfolio: Portfolio,
  rate: number | undefined,
): PortfolioRow {
  const stored = portfolioValue(portfolio)
  const value = convertAt(stored, rate)
  const leftOut = portfolio.leftOut ?? []
  const holdings = valueLeftOut(leftOut)
  const missing =
    stored !== null
      ? [asLeftOut(portfolio, "NO_RATE", stored < 0)]
      : [asLeftOut(portfolio, "NO_VALUE")]
  return {
    portfolio,
    value,
    gain: convertAt(portfolioChange(portfolio), rate),
    changedValue: convertAt(portfolioChangedValue(portfolio), rate),
    gainPercent: changePercent(
      portfolioChange(portfolio),
      portfolioChangedValue(portfolio),
    ),
    irr: portfolioIrr(portfolio),
    leftOut,
    outOfTotal:
      value !== null || (stored === null && holdings.length > 0)
        ? holdings
        : missing,
  }
}

/** `row` with what svc-position values the portfolio at today. */
function sentRow(row: PortfolioRow, sent: NetWorthPortfolio): PortfolioRow {
  const leftOut = sent.leftOut ?? []
  // Of the last valuation as in `row`, and absent from an older svc-position.
  const { gainOnDay: gain = row.gain } = sent
  const { gainOnDayValue: changedValue = row.changedValue } = sent
  return {
    portfolio: row.portfolio,
    value: sent.value,
    gain,
    changedValue,
    gainPercent: changePercent(gain, changedValue),
    irr: sent.irr,
    leftOut,
    outOfTotal: valueLeftOut(leftOut),
  }
}

/** Whether `netWorth` is of `portfolios`, no more and no fewer. */
export function coversExactly(
  netWorth: NetWorth,
  portfolios: Pick<Portfolio, "id">[],
): boolean {
  const ids = new Set(netWorth.portfolios.map(({ id }) => id))
  return (
    ids.size === portfolios.length && portfolios.every(({ id }) => ids.has(id))
  )
}

/** `rows` as svc-position values them for `netWorth`, which covers them exactly. */
export function sentRows(
  rows: PortfolioRow[],
  { portfolios }: NetWorth,
): PortfolioRow[] {
  const byId = new Map(portfolios.map((sent) => [sent.id, sent]))
  return rows.map((row) => {
    const sent = byId.get(row.portfolio.id)
    return sent ? sentRow(row, sent) : row
  })
}

/** What a change of `row` leaves out: with its value, all that has none. */
const outOfChange = ({
  portfolio,
  value,
  gain,
  leftOut,
  outOfTotal,
}: PortfolioRow): LeftOut[] => {
  if (value === null) return outOfTotal
  return gain === null
    ? [asLeftOut(portfolio, "NO_VALUE")]
    : withoutKnownCost(leftOut)
}

/** `rows` added up. What has no value is named beside the value; beside the change only when that leaves out more. */
export function addUp(rows: PortfolioRow[]): PortfoliosTotal {
  const leftOut = mergeLeftOut(rows.map((row) => row.outOfTotal))
  const gain = knownTotal(rows.map((row) => row.gain))
  const isChangeShort = rows.some(
    (row) =>
      row.value !== null &&
      (row.gain === null || rowChangeLeftOut(row.leftOut).length > 0),
  )
  return {
    value: knownTotal(
      rows.map((row) => row.value),
      leftOut,
    ),
    leftOut,
    gain,
    gainPercent: changePercent(
      gain,
      knownTotal(
        rows.map((row) => row.changedValue),
        leftOut,
      ),
    ),
    gainLeftOut: isChangeShort
      ? mergeLeftOut([namedOnly(rows.flatMap(outOfChange))])
      : [],
  }
}

/**
 * svc-position's total of `rows`: the part of the net worth in portfolios. Its
 * change is of the net worth; with accounts outside a portfolio, the percent
 * is measured without them.
 */
export function sentTotal(
  rows: PortfolioRow[],
  {
    holdingsValue,
    totalValue,
    standaloneCompositeValue,
    gainOnDay,
    gainOnDayValue,
    gainOnDayPercent,
    leftOut,
  }: NetWorth,
): PortfoliosTotal {
  const isMeasuredHere =
    gainOnDayValue === undefined || standaloneCompositeValue !== 0
  const missing = mergeLeftOut(rows.map((row) => row.outOfTotal))
  return {
    value: holdingsValue,
    leftOut: holdingsValue === null ? missing : namedOnly(missing),
    gain: gainOnDay,
    gainPercent: isMeasuredHere
      ? changePercent(
          gainOnDay,
          lessKnown(
            gainOnDayValue ?? totalValue,
            standaloneCompositeValue ?? 0,
          ),
        )
      : (gainOnDayPercent ?? null),
    gainLeftOut: rowChangeLeftOut(leftOut ?? []),
  }
}
