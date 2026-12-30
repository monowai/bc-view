import type {
  Currency,
  GroupTotal,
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
import { timesKnown } from "../known"
import { getReportCategory } from "../categoryMapping"
import { changeWithout, knownTotal, mergeLeftOut } from "../leftOut"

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

/** svc-position's `total` as the columns name it. Without one nothing is known. */
export const asSubTotal = (
  total: Total | undefined,
  currency: Currency,
): SubTotalValues => ({
  currency: total?.currency ?? currency,
  marketValue: total?.marketValue ?? null,
  weight: total?.weight ?? null,
  gainOnDay: total?.gainOnDay ?? null,
  gainOnDayValue: total?.gainOnDayValue ?? null,
  changePercent: timesKnown(total?.gainOnDayPercent ?? null, 0.01),
  dividends: total?.income ?? null,
  sales: total?.sales ?? null,
  purchases: total?.purchases ?? null,
  costValue: total?.costValue ?? null,
  realisedGain: total?.realisedGain ?? null,
  unrealisedGain: total?.unrealisedGain ?? null,
  totalGain: total?.gain ?? null,
  irr: total?.irr ?? null,
  leftOut: total?.leftOut ?? [],
})

const totalOfNothing = (currency: Currency): Total => ({
  currency,
  marketValue: 0,
  purchases: 0,
  sales: 0,
  cash: 0,
  income: 0,
  gain: 0,
  irr: null,
  gainOnDay: 0,
  gainOnDayValue: 0,
  gainOnDayPercent: null,
  costValue: 0,
  realisedGain: 0,
  unrealisedGain: 0,
  weight: 0,
  leftOut: [],
})

const inEachView = (
  totals: Partial<Record<ValueIn, Total>> | undefined,
  currency: Currency,
): Record<ValueIn, SubTotalValues> => ({
  [ValueIn.PORTFOLIO]: asSubTotal(totals?.[ValueIn.PORTFOLIO], currency),
  [ValueIn.BASE]: asSubTotal(totals?.[ValueIn.BASE], currency),
  [ValueIn.TRADE]: asSubTotal(totals?.[ValueIn.TRADE], currency),
})

/** Whether `position` is no longer held, and still in one of the totals: what cash was paid in is in none. */
function countsAsSold(position: Position, view: ValueIn): boolean {
  if (position.quantityValues.total !== 0) return false
  const { dividends, purchases, sales, realisedGain, totalGain, gainOnDay } =
    position.moneyValues[view]
  const gained = [purchases, sales, realisedGain, totalGain, gainOnDay]
  return [dividends, ...(holdsCash(position.asset) ? [] : gained)].some(Boolean)
}

/** The totals svc-position sends of a group. */
export const groupTotalOf = (
  { groupTotals }: Partial<Pick<HoldingContract, "groupTotals">>,
  groupBy: GroupBy,
  groupKey: string,
): GroupTotal | undefined =>
  groupTotals?.[propertyPathToApiValue(groupBy)]?.[groupKey]

/**
 * The change on the day of `groups` together. Cash gains nothing, so a group of
 * it alone never stands for one whose change is not known.
 */
export function changeOfGroups(
  groups: HoldingGroup[],
  view: ValueIn,
): Pick<SubTotalValues, "gainOnDay" | "leftOut"> {
  const leftOut = mergeLeftOut(groups.map((g) => g.subTotals[view].leftOut))
  const changes = groups
    .filter(({ positions }) => !positions.every((p) => holdsCash(p.asset)))
    .map(({ subTotals }) => subTotals[view])
  // One that names nothing holds something that counts and is not known.
  const isKnown = changes.every(
    (change) =>
      change.gainOnDay !== null || changeWithout(change.leftOut).length > 0,
  )
  return {
    gainOnDay: isKnown ? knownTotal(changes.map((c) => c.gainOnDay)) : null,
    leftOut,
  }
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
 * The holdings by group, each with svc-position's totals. `hideEmpty` leaves
 * out what was sold out of, from the groups and their totals; the total of all
 * still counts it.
 */
export function calculateHoldings(
  contract: HoldingContract,
  hideEmpty: boolean,
  valueIn: ValueIn,
  groupBy: GroupBy,
): Holdings {
  const totalsIn = totalsViewOf(contract, valueIn)
  const positions = Object.values(contract.positions)
  // svc-position sends no totals of an empty portfolio.
  const totals =
    contract.totals[totalsIn] ?? totalOfNothing(contract.portfolio.currency)
  const { currency } = totals

  const holdingGroups: Record<string, HoldingGroup> = {}
  for (const position of positions) {
    if (hideEmpty && position.quantityValues.total === 0) continue
    const key = getGroupKey(groupBy, position)
    if (!holdingGroups[key]) {
      const sent = groupTotalOf(contract, groupBy, key)
      const shown = (hideEmpty ? sent?.held : null) ?? sent?.all
      holdingGroups[key] = {
        positions: [],
        subTotals: inEachView(shown, currency),
      }
    }
    holdingGroups[key].positions.push(position)
  }

  return {
    portfolio: contract.portfolio,
    holdingGroups,
    valueIn,
    totalsIn,
    currency,
    totals,
    viewTotals: asSubTotal(totals, currency),
    soldHidden: hideEmpty
      ? positions.filter((p) => countsAsSold(p, totalsIn)).length
      : 0,
  }
}
