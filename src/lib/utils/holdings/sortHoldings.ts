import type { ValueInOption } from "types/constants"
import { HoldingGroup, Position } from "types/beancounter"
import { isNonTradeable } from "@lib/assets/assetUtils"
import { compareKnown } from "../known"
import { dayPercentOf } from "../leftOut"

export type SortConfig = {
  key: string | null
  direction: "asc" | "desc"
}

function getValueForSorting(
  position: any,
  sortKey: string,
  valueIn: ValueInOption,
): number | string | null {
  switch (sortKey) {
    case "assetName":
      return position.asset.code.toLowerCase()
    case "price":
      return position.moneyValues[valueIn].priceData?.close ?? null
    case "changePercent":
      return dayPercentOf(position, valueIn) ?? null
    case "gainOnDay":
      return position.moneyValues[valueIn].gainOnDay ?? null
    case "quantity":
      return position.quantityValues.total || 0
    case "costValue":
      return position.moneyValues[valueIn].costValue ?? null
    case "marketValue":
      return position.moneyValues[valueIn].marketValue ?? null
    case "dividends":
      return position.moneyValues[valueIn].dividends ?? null
    case "unrealisedGain":
      return position.moneyValues[valueIn].unrealisedGain ?? null
    case "realisedGain":
      return position.moneyValues[valueIn].realisedGain ?? null
    case "irr":
      return position.moneyValues[valueIn].irr ?? null
    case "weight":
      return position.moneyValues[valueIn].weight ?? null
    case "totalGain":
      return position.moneyValues[valueIn].totalGain ?? null
    default:
      return position.asset.code.toLowerCase()
  }
}

/**
 * Compare two positions, ensuring cash-related positions come last.
 * Returns negative if a should come before b, positive if after.
 */
function compareCashLast(a: Position, b: Position): number {
  const aIsCash = isNonTradeable(a.asset)
  const bIsCash = isNonTradeable(b.asset)

  if (aIsCash && !bIsCash) return 1 // a is cash, b is not -> a comes after
  if (!aIsCash && bIsCash) return -1 // a is not cash, b is -> a comes before
  return 0 // both same type, no preference
}

export function sortPositions(
  holdingGroup: HoldingGroup,
  sortConfig: SortConfig,
  valueIn: ValueInOption,
): HoldingGroup {
  if (!sortConfig.key) return holdingGroup

  const sortedPositions = [...holdingGroup.positions].sort((a, b) => {
    // First, separate cash from non-cash (cash always comes last)
    const cashComparison = compareCashLast(a, b)
    if (cashComparison !== 0) return cashComparison

    // Then sort by the selected key
    const aValue = getValueForSorting(a, sortConfig.key!, valueIn)
    const bValue = getValueForSorting(b, sortConfig.key!, valueIn)

    if (typeof aValue === "string" && typeof bValue === "string") {
      const result = aValue.localeCompare(bValue)
      return sortConfig.direction === "asc" ? result : -result
    }
    return compareKnown(
      aValue as number | null,
      bValue as number | null,
      sortConfig.direction,
    )
  })

  return {
    ...holdingGroup,
    positions: sortedPositions,
  }
}
