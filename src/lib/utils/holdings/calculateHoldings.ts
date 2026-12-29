import {
  Currency,
  GroupReturns,
  HoldingContract,
  HoldingGroup,
  Holdings,
  Position,
  SubTotalValues,
  Total,
} from "types/beancounter"
import { holdsCash, isCash } from "@lib/assets/assetUtils"
import { GroupBy, ValueIn } from "@components/features/holdings/GroupByOptions"
import { propertyPathToApiValue } from "types/constants"
import { getReportCategory } from "../categoryMapping"
import { partOf } from "../known"
import {
  dayChangeOf,
  hasKnownGain,
  knownPart,
  knownTotal,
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
 * What `positions` come to in one view: the known part, naming the rest. A
 * holding without a value is in none of it; one whose cost or gain is not
 * known is in the value only. Cash gains nothing, so it never makes the gain of
 * the other holdings known; nor their income, unless it earned interest. The
 * IRR is svc-position's to give, so it is none here.
 */
export function subTotalOf(
  positions: Position[],
  valueIn: ValueIn,
  currency: Currency,
): SubTotalValues {
  const known = knownPart(positions, valueIn)
  const valued = new Set(known.counted)
  const gained = new Set(known.counted.filter((p) => hasKnownGain(p, valueIn)))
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
    weight:
      known.value === null ? null : knownTotal(positions.map(figure("weight"))),
    ...dayChangeOf(positions, valueIn),
    dividends: total(
      "dividends",
      valued,
      positions.filter(
        (p) => !holdsCash(p.asset) || figure("dividends")(p) !== 0,
      ),
    ),
    sales: total("sales", valued),
    purchases: total("purchases", gained),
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

function zeroTotal(currency: Currency): Total {
  return {
    marketValue: 0,
    purchases: 0,
    sales: 0,
    cash: 0,
    income: 0,
    gain: 0,
    irr: null,
    currency: currency,
  }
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
 * `positions` with their weights: in each view a holding's value of the known
 * total of that view, so what is left out of the one is left out of the other.
 * (An older svc-position sends the weights in BASE for every view.)
 */
function weighed(contract: HoldingContract, positions: Position[]): Position[] {
  const weightsIn = (view: ValueIn): ((p: Position) => number | null) => {
    const from = totalsViewOf(contract, view)
    const total = knownPart(positions, from).value
    return (p) => partOf(p.moneyValues[from].marketValue, total)
  }
  const views = Object.values(ValueIn).map(
    (view) => [view, weightsIn(view)] as const,
  )
  return positions.map((position) => {
    const moneyValues = { ...position.moneyValues }
    views.forEach(([view, weightOf]) => {
      moneyValues[view] = { ...moneyValues[view], weight: weightOf(position) }
    })
    return { ...position, moneyValues }
  })
}

export function calculateHoldings(
  contract: HoldingContract,
  hideEmpty: boolean,
  valueIn: ValueIn,
  groupBy: GroupBy,
): Holdings {
  const totalsIn = totalsViewOf(contract, valueIn)
  const held = weighed(
    contract,
    Object.values(contract.positions).filter(
      (position) => !(hideEmpty && position.quantityValues.total === 0),
    ),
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
  byGroup.forEach((positions, groupKey) => {
    const subTotalIn = (view: ValueIn): SubTotalValues => {
      const from = totalsViewOf(contract, view)
      return {
        ...subTotalOf(positions, from, positions[0].moneyValues[from].currency),
        irr: groupIrr(contract.groupReturns, groupBy, groupKey, from),
      }
    }
    holdingGroups[groupKey] = {
      positions,
      subTotals: {
        [ValueIn.PORTFOLIO]: subTotalIn(ValueIn.PORTFOLIO),
        [ValueIn.BASE]: subTotalIn(ValueIn.BASE),
        [ValueIn.TRADE]: subTotalIn(ValueIn.TRADE),
      },
    }
  })
  const totals = contract.totals[totalsIn] ?? zeroTotal(totalsCurrency)

  return {
    portfolio: contract.portfolio,
    holdingGroups,
    valueIn,
    totalsIn,
    currency: totalsCurrency,
    totals,
    viewTotals: {
      ...subTotalOf(held, totalsIn, totalsCurrency),
      irr: totals.irr,
    },
  }
}
