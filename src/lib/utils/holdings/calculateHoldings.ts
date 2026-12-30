import {
  Currency,
  GroupReturns,
  HoldingContract,
  HoldingGroup,
  Holdings,
  LeftOut,
  Position,
  SubTotalValues,
  Total,
} from "types/beancounter"
import { holdsCash, isCash } from "@lib/assets/assetUtils"
import { GroupBy, ValueIn } from "@components/features/holdings/GroupByOptions"
import { propertyPathToApiValue } from "types/constants"
import { timesKnown } from "../known"
import { getReportCategory } from "../categoryMapping"
import {
  type DayChange,
  dayChangeOf,
  hasKnownGain,
  knownPart,
  knownTotal,
  readLeftOut,
  withoutCost,
} from "../leftOut"

function getPath(path: string, position: Position): string {
  return path
    .split(".")
    .reduce(
      (p: any, path: string) => (p && p[path]) || "undefined",
      position,
    ) as unknown as string
}

/**
 * Gets the group key for a position based on the groupBy option.
 * For ASSET_CLASS grouping, uses report categories with backward compatibility.
 * For SECTOR grouping, uses sector classification with "Unclassified" as fallback.
 * For MARKET_CURRENCY grouping, Cash assets are grouped by their asset code; non-cash
 *   assets are grouped by their trade currency (not market currency, which is wrong for
 *   PRIVATE market assets that have no inherent currency).
 * For MARKET grouping, cash-like assets (CASH currencies, ACCOUNT bank accounts,
 *   TRADE accounts) collapse into the CASH group instead of using their backing
 *   market.code (which is PRIVATE for ACCOUNT/TRADE).
 */
export function getGroupKey(groupBy: GroupBy, position: Position): string {
  if (groupBy === GroupBy.ASSET_CLASS) {
    // Use report categories for asset class grouping
    return getReportCategory(position.asset)
  }
  if (groupBy === GroupBy.SECTOR) {
    // Use sector with fallback for unclassified assets
    return position.asset.sector || "Unclassified"
  }
  if (groupBy === GroupBy.MARKET_CURRENCY) {
    // Cash assets are grouped by their asset code (the currency they represent)
    if (isCash(position.asset)) {
      return position.asset.code
    }
    // Non-cash assets use the trade currency, not the market currency.
    // The market currency is wrong for PRIVATE market assets which have no inherent currency.
    return (
      position.moneyValues["TRADE"]?.currency?.code ||
      getPath(groupBy, position)
    )
  }
  if (groupBy === GroupBy.MARKET) {
    if (holdsCash(position.asset)) {
      return "CASH"
    }
  }
  return getPath(groupBy, position)
}

type MoneyFigures = Omit<
  SubTotalValues,
  "currency" | "irr" | "leftOut" | "gainOnDayLeftOut" | "changePercent"
>

/**
 * What `positions` come to in one view, by svc-position's rules for its totals:
 * the known part, naming the rest. A holding without a value is in the income
 * only; one whose gain is not known is in neither cost nor gain. Purchases ask
 * no more than that what was paid in is known. Cash gains nothing, so it never
 * makes the gain of the other holdings known; nor their income, unless it
 * earned interest. The IRR is svc-position's to give, so it is none here.
 * `sent` is what its total leaves out.
 */
export function subTotalOf(
  positions: Position[],
  valueIn: ValueIn,
  currency: Currency,
  sent?: LeftOut[],
): SubTotalValues {
  const known = knownPart(positions, valueIn)
  const valued = new Set(known.counted)
  const gained = new Set(known.counted.filter((p) => hasKnownGain(p, valueIn)))
  const paidIn = new Set(
    known.counted.filter((p) => p.moneyValues[valueIn].costBasis !== null),
  )
  const investments = positions.filter((p) => !holdsCash(p.asset))
  const figure =
    (key: keyof MoneyFigures) =>
    (p: Position): number | null =>
      p.moneyValues[valueIn][key]
  const total = (
    key: keyof MoneyFigures,
    counted: Set<Position>,
    of = investments,
  ): number | null =>
    knownTotal(of.map((p) => (counted.has(p) ? figure(key)(p) : null)))
  return {
    currency,
    marketValue: known.value,
    weight: knownPart(positions, valueIn, figure("weight")).value,
    ...dayChangeOf(positions, valueIn, sent),
    dividends: knownTotal(
      positions
        .filter((p) => !holdsCash(p.asset) || figure("dividends")(p) !== 0)
        .map(figure("dividends")),
    ),
    sales: total("sales", valued),
    purchases: total("purchases", paidIn),
    costValue: total("costValue", gained, positions),
    realisedGain: total("realisedGain", gained),
    unrealisedGain: total("unrealisedGain", gained),
    totalGain: total("totalGain", gained),
    irr: null,
    leftOut: [
      ...known.leftOut,
      ...known.counted.filter((p) => !gained.has(p)).map(withoutCost),
    ],
  }
}

/** `own`, worked out here of `positions`, in the shape svc-position sends its totals. */
const asTotal = (
  own: SubTotalValues,
  positions: Position[],
  view: ValueIn,
): Total => ({
  currency: own.currency,
  marketValue: own.marketValue,
  purchases: own.purchases,
  sales: own.sales,
  cash: knownPart(
    positions.filter((p) => holdsCash(p.asset)),
    view,
  ).value,
  income: own.dividends,
  gain: own.totalGain,
  irr: own.irr,
})

/** Whether `position` is no longer held, and still in one of the totals. */
function countsAsSold(position: Position, view: ValueIn): boolean {
  if (position.quantityValues.total !== 0) return false
  const { currency } = position.moneyValues[view]
  const own = subTotalOf([position], view, currency)
  return [
    own.purchases,
    own.sales,
    own.dividends,
    own.realisedGain,
    own.totalGain,
    own.gainOnDay,
  ].some(Boolean)
}

/**
 * The IRR svc-position worked out for a group of holdings, or null when it has
 * none. It cannot be worked out here: an average of the holdings' own IRRs is
 * not the group's.
 */
export function groupIrr(
  groupReturns: GroupReturns | undefined,
  groupBy: GroupBy,
  groupKey: string,
  valueIn: ValueIn,
): number | null {
  const views = groupReturns?.[propertyPathToApiValue(groupBy)]?.[groupKey]
  return views?.[valueIn] ?? null
}

/**
 * The view that totals of `view` are in. Trade values in several currencies
 * cannot be added up, so there it is BASE, as svc-position has it.
 */
export const totalsViewOf = (
  { isMixedCurrencies }: Pick<HoldingContract, "isMixedCurrencies">,
  view: ValueIn,
): ValueIn =>
  view === ValueIn.TRADE && isMixedCurrencies ? ValueIn.BASE : view

/**
 * The change on the day of all that is held: svc-position's total, and what it
 * leaves out by name. Worked out here in trade currency, where it sends none,
 * and for an older one, which counts what is not known as 0.
 */
function dayChangeOfAll(
  { positions, totals }: HoldingContract,
  view: ValueIn,
): DayChange {
  const total = totals[view]
  const change = dayChangeOf(Object.values(positions), view, total?.leftOut)
  if (view === ValueIn.TRADE || total?.gainOnDayValue === undefined)
    return change
  return {
    ...change,
    gainOnDay: total.gainOnDay ?? null,
    changePercent: timesKnown(total.gainOnDayPercent ?? null, 0.01),
  }
}

export function calculateHoldings(
  contract: HoldingContract,
  hideEmpty: boolean,
  valueIn: ValueIn,
  groupBy: GroupBy,
): Holdings {
  const totalsIn = totalsViewOf(contract, valueIn)
  const positions = Object.values(contract.positions)
  const held = positions.filter(
    (position) => !(hideEmpty && position.quantityValues.total === 0),
  )

  // Handle empty portfolios - use portfolio currency as fallback
  const totalsCurrency =
    contract.totals[totalsIn]?.currency ?? contract.portfolio.currency

  const byGroup = new Map<string, Position[]>()
  held.forEach((position) => {
    const groupKey = getGroupKey(groupBy, position)
    byGroup.set(groupKey, [...(byGroup.get(groupKey) ?? []), position])
  })
  const holdingGroups: Record<string, HoldingGroup> = {}
  byGroup.forEach((members, groupKey) => {
    const subTotalIn = (view: ValueIn): SubTotalValues => {
      const from = totalsViewOf(contract, view)
      return {
        ...subTotalOf(
          members,
          from,
          members[0].moneyValues[from].currency,
          contract.totals[from]?.leftOut,
        ),
        irr: groupIrr(contract.groupReturns, groupBy, groupKey, from),
      }
    }
    holdingGroups[groupKey] = {
      positions: members,
      subTotals: {
        [ValueIn.PORTFOLIO]: subTotalIn(ValueIn.PORTFOLIO),
        [ValueIn.BASE]: subTotalIn(ValueIn.BASE),
        [ValueIn.TRADE]: subTotalIn(ValueIn.TRADE),
      },
    }
  })
  // All that counts, sold or not, as svc-position totals it. Of cost, realised
  // and unrealised gain and weight it sends no total.
  const own = subTotalOf(positions, totalsIn, totalsCurrency)
  const totals = {
    ...asTotal(own, positions, totalsIn),
    ...contract.totals[totalsIn],
  }
  const leftOut = readLeftOut(totals.leftOut, positions, totalsIn)

  return {
    portfolio: contract.portfolio,
    holdingGroups,
    valueIn,
    totalsIn,
    currency: totalsCurrency,
    totals: {
      ...totals,
      leftOut,
    },
    viewTotals: {
      ...own,
      marketValue: totals.marketValue,
      purchases: totals.purchases,
      sales: totals.sales,
      dividends: totals.income,
      totalGain: totals.gain,
      ...dayChangeOfAll(contract, totalsIn),
      irr: totals.irr,
      leftOut: leftOut ?? own.leftOut,
    },
    soldHidden: hideEmpty
      ? positions.filter((p) => countsAsSold(p, totalsIn)).length
      : 0,
  }
}
