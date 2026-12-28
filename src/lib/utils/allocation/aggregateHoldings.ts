import { HoldingContract, Holdings, Position } from "types/beancounter"
import { GroupBy, ValueIn } from "@components/features/holdings/GroupByOptions"
import { getGroupKey, groupIrr } from "../holdings/calculateHoldings"

export type GroupingMode = "category" | "asset" | "market" | "sector"

export interface AllocationSlice {
  [key: string]: string | number | null // Index signature for Recharts compatibility
  key: string
  label: string
  value: number
  percentage: number
  color: string
  gainOnDay: number
  /** Null when there is none, or an older svc-position sends none. */
  irr: number | null
}

// Color palette for report categories
const CATEGORY_COLORS: Record<string, string> = {
  Equity: "#3B82F6", // blue
  ETF: "#10B981", // green
  "Mutual Fund": "#8B5CF6", // purple
  Cash: "#6B7280", // gray
  Property: "#F59E0B", // amber
  Pension: "#0EA5E9", // sky — composite assets (CPF / ILP / generic)
}

// Fallback colors for dynamic values
const FALLBACK_COLORS = [
  "#3B82F6", // blue
  "#10B981", // green
  "#F59E0B", // amber
  "#EF4444", // red
  "#8B5CF6", // purple
  "#EC4899", // pink
  "#14B8A6", // teal
  "#6366F1", // indigo
  "#84CC16", // lime
  "#F97316", // orange
]

function getColor(key: string, index: number): string {
  return CATEGORY_COLORS[key] || FALLBACK_COLORS[index % FALLBACK_COLORS.length]
}

/** Allocation modes that group exactly as the holdings table does. */
const TABLE_GROUP_BY: Partial<Record<GroupingMode, GroupBy>> = {
  category: GroupBy.ASSET_CLASS,
  sector: GroupBy.SECTOR,
  market: GroupBy.MARKET,
}

function allocationGroup(
  position: Position,
  groupBy: GroupingMode,
): { key: string; label: string } {
  if (groupBy === "asset") {
    return { key: position.asset.code, label: position.asset.name }
  }
  const tableGroupBy = TABLE_GROUP_BY[groupBy]
  if (!tableGroupBy) return { key: "unknown", label: "Unknown" }
  const key = getGroupKey(tableGroupBy, position)
  return { key, label: key }
}

/** The IRR of a slice: its group's, or the holding's own when it is one holding. */
function sliceIrr(
  { groupReturns, positions }: HoldingContract,
  groupBy: GroupingMode,
  key: string,
  valueIn: ValueIn,
): number | null {
  const tableGroupBy = TABLE_GROUP_BY[groupBy]
  if (tableGroupBy) return groupIrr(groupReturns, tableGroupBy, key, valueIn)
  const holdings = Object.values(positions).filter((p) => p.asset.code === key)
  return holdings.length === 1
    ? (holdings[0].moneyValues[valueIn]?.irr ?? null)
    : null
}

interface AggregatedData {
  label: string
  value: number
  gainOnDay: number
}

/**
 * Transform aggregated holdings from backend into chart slices.
 * The backend has already aggregated positions across all portfolios.
 */
export function transformToAllocationSlices(
  holdingContract: HoldingContract,
  groupBy: GroupingMode,
  valueIn: ValueIn,
): AllocationSlice[] {
  if (!holdingContract.positions) {
    return []
  }

  // Aggregate market values and gainOnDay by group
  const aggregated = new Map<string, AggregatedData>()

  for (const positionKey of Object.keys(holdingContract.positions)) {
    const position = holdingContract.positions[positionKey]
    const moneyValues = position.moneyValues[valueIn]

    if (!moneyValues) continue

    const { key, label } = allocationGroup(position, groupBy)
    const marketValue = moneyValues.marketValue || 0
    const gainOnDay = moneyValues.gainOnDay || 0

    const existing = aggregated.get(key)
    if (existing) {
      existing.value += marketValue
      existing.gainOnDay += gainOnDay
    } else {
      aggregated.set(key, {
        label,
        value: marketValue,
        gainOnDay,
      })
    }
  }

  // Convert to array and calculate total
  const entries = Array.from(aggregated.entries())
  const total = entries.reduce((sum, [, data]) => sum + data.value, 0)

  if (total === 0) {
    return []
  }

  const slices: AllocationSlice[] = entries.map(([key, data], index) => ({
    key,
    label: data.label,
    value: data.value,
    percentage: (data.value / total) * 100,
    color: getColor(key, index),
    gainOnDay: data.gainOnDay,
    irr: sliceIrr(holdingContract, groupBy, key, valueIn),
  }))

  // Sort by value descending
  slices.sort((a, b) => b.value - a.value)

  return slices
}

/**
 * FX-aware variant of {@link transformToAllocationSlices} for the Net Worth
 * (wealth) view, where positions span multiple base currencies. Values are
 * taken from each position's BASE money values and converted to the display
 * currency via `fxRates[baseCurrencyCode]` — the same per-position rule
 * `useWealthSummary` applies — so the grouped allocation reconciles with the
 * rest of the wealth page rather than mixing raw currencies. A position whose
 * currency has no rate is left out rather than valued at 1, so a foreign
 * amount is never charted or summed as if it were in the display currency.
 */
export function transformFxAllocationSlices(
  holdingContract: HoldingContract,
  groupBy: GroupingMode,
  fxRates: Record<string, number>,
): AllocationSlice[] {
  if (!holdingContract.positions) {
    return []
  }

  const aggregated = new Map<string, AggregatedData>()

  for (const positionKey of Object.keys(holdingContract.positions)) {
    const position = holdingContract.positions[positionKey]
    const moneyValues = position.moneyValues?.BASE
    if (!moneyValues) continue

    const currency = moneyValues.currency?.code
    const rate = currency === undefined ? undefined : fxRates[currency]
    if (rate === undefined) continue
    const { key, label } = allocationGroup(position, groupBy)
    const marketValue = (moneyValues.marketValue || 0) * rate
    const gainOnDay = (moneyValues.gainOnDay || 0) * rate

    const existing = aggregated.get(key)
    if (existing) {
      existing.value += marketValue
      existing.gainOnDay += gainOnDay
    } else {
      aggregated.set(key, {
        label,
        value: marketValue,
        gainOnDay,
      })
    }
  }

  const entries = Array.from(aggregated.entries())
  const total = entries.reduce((sum, [, data]) => sum + data.value, 0)
  if (total === 0) {
    return []
  }

  // Suppress zero-value holdings (e.g. fully-exited positions) — they add
  // noise to the legend and render as invisible slices.
  const slices: AllocationSlice[] = entries
    .filter(([, data]) => data.value !== 0)
    .map(([key, data], index) => ({
      key,
      label: data.label,
      value: data.value,
      percentage: (data.value / total) * 100,
      color: getColor(key, index),
      gainOnDay: data.gainOnDay,
      irr: sliceIrr(holdingContract, groupBy, key, ValueIn.BASE),
    }))

  slices.sort((a, b) => b.value - a.value)
  return slices
}

/**
 * Build chart slices from svc-retire's server-side asset breakdown. Used by
 * the Independence plan page so composite assets (CPF / ILP / generic
 * pensions) appear alongside portfolio categories without bc-view having to
 * re-derive them from svc-position holdings (which never see composite
 * balances). See `feedback_backend_drives_display_data`.
 */
export function serverBreakdownToAllocationSlices(
  breakdown: Array<{ category: string; value: number }>,
): AllocationSlice[] {
  if (!breakdown || breakdown.length === 0) return []
  const total = breakdown.reduce((sum, b) => sum + Number(b.value || 0), 0)
  if (total <= 0) return []
  const slices: AllocationSlice[] = breakdown.map((b, index) => {
    const value = Number(b.value || 0)
    return {
      key: b.category,
      label: b.category,
      value,
      percentage: (value / total) * 100,
      color: getColor(b.category, index),
      gainOnDay: 0,
      irr: null,
    }
  })
  slices.sort((a, b) => b.value - a.value)
  return slices
}

/**
 * Transform Holdings (with pre-calculated holdingGroups) into chart slices.
 * The IRR is the one the subtotal shows.
 */
export function transformHoldingsToAllocationSlices(
  holdings: Holdings,
  valueIn: ValueIn,
): AllocationSlice[] {
  if (!holdings.holdingGroups) {
    return []
  }

  const entries = Object.entries(holdings.holdingGroups)
  const total = entries.reduce(
    (sum, [, group]) => sum + group.subTotals[valueIn].marketValue,
    0,
  )

  if (total === 0) {
    return []
  }

  const slices: AllocationSlice[] = entries.map(([groupKey, group], index) => {
    const subTotals = group.subTotals[valueIn]
    return {
      key: groupKey,
      label: groupKey,
      value: subTotals.marketValue,
      percentage: (subTotals.marketValue / total) * 100,
      color: getColor(groupKey, index),
      gainOnDay: subTotals.gainOnDay,
      irr: subTotals.irr,
    }
  })

  // Sort by value descending
  slices.sort((a, b) => b.value - a.value)

  return slices
}
