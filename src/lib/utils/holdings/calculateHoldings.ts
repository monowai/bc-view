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
import { isNonTradeable, isCash } from "@lib/assets/assetUtils"
import { GroupBy, ValueIn } from "@components/features/holdings/GroupByOptions"
import { propertyPathToApiValue } from "types/constants"
import { getReportCategory } from "../categoryMapping"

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
    if (
      position.asset.cashLike ||
      position.asset.assetCategory.id === "TRADE"
    ) {
      return "CASH"
    }
  }
  return getPath(groupBy, position)
}

/** The sum of two figures: not known when either is not. */
export const addKnown = (a: number | null, b: number | null): number | null =>
  a === null || b === null ? null : a + b

// Helper function to update total
function updateSubTotal(
  subTotal: SubTotalValues,
  position: Position,
  valueIn: ValueIn,
): SubTotalValues {
  const keys = [
    "marketValue",
    "costValue",
    "dividends",
    "realisedGain",
    "unrealisedGain",
  ] as const
  keys.forEach((key) => {
    if (typeof position.moneyValues[valueIn][key] === "number") {
      subTotal[key] += position.moneyValues[valueIn][key]
    }
  })
  subTotal.totalGain = addKnown(
    subTotal.totalGain,
    position.moneyValues[valueIn].totalGain,
  )
  if (isNonTradeable(position.asset)) {
    subTotal.weight += position.moneyValues[valueIn].weight
  } else {
    subTotal.purchases += position.moneyValues[valueIn].purchases
    subTotal.sales += position.moneyValues[valueIn].sales
    subTotal.weight += position.moneyValues[valueIn].weight
    if (position.moneyValues[valueIn].priceData) {
      if (position.moneyValues[valueIn].priceData.changePercent) {
        subTotal.gainOnDay += position.moneyValues[valueIn].gainOnDay
      }
    }
  }
  return subTotal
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

function zeroSubTotals(currency: Currency): SubTotalValues {
  return {
    currency: currency,
    costValue: 0,
    marketValue: 0,
    dividends: 0,
    purchases: 0,
    sales: 0,
    realisedGain: 0,
    unrealisedGain: 0,
    totalGain: 0,
    gainOnDay: 0,
    weight: 0,
    irr: null,
  }
}

function createHoldingGroup(
  _groupKey: string,
  position: Position,
): HoldingGroup {
  const initialTotals: Record<ValueIn, SubTotalValues> = {
    [ValueIn.PORTFOLIO]: zeroSubTotals(
      position.moneyValues[ValueIn.PORTFOLIO].currency,
    ),
    [ValueIn.BASE]: zeroSubTotals(position.moneyValues[ValueIn.BASE].currency),
    [ValueIn.TRADE]: zeroSubTotals(
      position.moneyValues[ValueIn.TRADE].currency,
    ),
  }

  return {
    positions: [],
    subTotals: initialTotals,
  }
}

function addSubtotalPosition(
  subTotals: Record<ValueIn, SubTotalValues>,
  position: Position,
): Record<ValueIn, SubTotalValues> {
  subTotals[ValueIn.BASE] = updateSubTotal(
    subTotals[ValueIn.BASE],
    position,
    ValueIn.BASE,
  )
  subTotals[ValueIn.PORTFOLIO] = updateSubTotal(
    subTotals[ValueIn.PORTFOLIO],
    position,
    ValueIn.PORTFOLIO,
  )
  subTotals[ValueIn.TRADE] = updateSubTotal(
    subTotals[ValueIn.TRADE],
    position,
    ValueIn.TRADE,
  )
  return subTotals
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

export function calculateHoldings(
  contract: HoldingContract,
  hideEmpty: boolean,
  valueIn: ValueIn,
  groupBy: GroupBy,
): Holdings {
  const filteredPositions = Object.keys(contract.positions).filter((key) => {
    const position = contract.positions[key]
    return !(hideEmpty && position.quantityValues.total === 0)
  })

  // Handle empty portfolios - use portfolio currency as fallback
  const totalsCurrency =
    contract.totals[valueIn]?.currency ?? contract.portfolio.currency

  const results = filteredPositions.reduce(
    (results: Holdings, group) => {
      const position = contract.positions[group] as Position
      const groupKey = getGroupKey(groupBy, position)
      results.holdingGroups[groupKey] =
        results.holdingGroups[groupKey] ||
        createHoldingGroup(groupKey, position)

      results.holdingGroups[groupKey].positions.push(position)
      results.holdingGroups[groupKey].subTotals = addSubtotalPosition(
        results.holdingGroups[groupKey].subTotals,
        position,
      )
      return results
    },
    {
      portfolio: contract.portfolio,
      holdingGroups: {}, // Initialize as an empty object
      valueIn: valueIn,
      currency: { code: "", symbol: "" } as Currency,
      totals: zeroTotal(totalsCurrency),
      viewTotals: zeroSubTotals(contract.portfolio.currency),
    },
  )

  // Post process results now that all positions have been processed
  results.valueIn = valueIn
  results.currency = totalsCurrency
  results.totals = contract.totals[valueIn] ?? zeroTotal(totalsCurrency)

  Object.entries(results.holdingGroups).forEach(([groupKey, group]) => {
    Object.values(ValueIn).forEach((view) => {
      group.subTotals[view].irr = groupIrr(
        contract.groupReturns,
        groupBy,
        groupKey,
        view,
      )
    })
  })

  results.viewTotals = calculateSummaryTotals(results, valueIn)
  return results
}

// Call calculateViewTotal after all holdingGroups have been computed
function calculateSummaryTotals(
  holdings: Holdings,
  valueIn: ValueIn,
): SubTotalValues {
  // Initialize viewTotals with zero values.
  const viewTotals = zeroSubTotals(holdings.currency!)
  Object.values(holdings.holdingGroups).forEach((group: HoldingGroup) => {
    // Update viewTotals for each group
    viewTotals.marketValue += group.subTotals[valueIn].marketValue
    viewTotals.weight += group.subTotals[valueIn].weight
    viewTotals.purchases += group.subTotals[valueIn].purchases
    viewTotals.sales += group.subTotals[valueIn].sales
    viewTotals.dividends += group.subTotals[valueIn].dividends
    viewTotals.gainOnDay += group.subTotals[valueIn].gainOnDay
    viewTotals.realisedGain += group.subTotals[valueIn].realisedGain
    viewTotals.unrealisedGain += group.subTotals[valueIn].unrealisedGain
    viewTotals.totalGain = addKnown(
      viewTotals.totalGain,
      group.subTotals[valueIn].totalGain,
    )
    viewTotals.costValue += group.subTotals[valueIn].costValue
  })
  viewTotals.irr = holdings.totals.irr

  // Return the updated viewTotals after the loop
  return viewTotals
}
