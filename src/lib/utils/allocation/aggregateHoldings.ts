import {
  HoldingContract,
  Holdings,
  MoneyValues,
  Position,
} from "types/beancounter"
import { GroupBy, ValueIn } from "@components/features/holdings/GroupByOptions"
import { getGroupKey, groupIrr } from "../holdings/calculateHoldings"
import { addKnown, compareKnown, percentOf, sumKnown } from "../known"
import { convertAt } from "../currency"

export type GroupingMode = "category" | "asset" | "market" | "sector"

export interface AllocationSlice {
  [key: string]: string | number | null // Index signature for Recharts compatibility
  key: string
  label: string
  /** Null when not known: a holding in it has no price, or no rate. */
  value: number | null
  /** Null for every slice when one value is not known, as the total is not. */
  percentage: number | null
  color: string
  gainOnDay: number | null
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

interface GroupFigures {
  label: string
  value: number | null
  gainOnDay: number | null
}

/** The slices of `groups`, largest first; none when they add up to nothing. */
function toSlices(
  groups: [string, GroupFigures][],
  irrOf: (key: string) => number | null,
): AllocationSlice[] {
  const total = sumKnown(groups.map(([, group]) => group.value))
  if (total === 0) return []
  return groups
    .map(([key, { label, value, gainOnDay }], index) => ({
      key,
      label,
      value,
      percentage: percentOf(value, total),
      color: getColor(key, index),
      gainOnDay,
      irr: irrOf(key),
    }))
    .sort((a, b) => compareKnown(a.value, b.value, "desc"))
}

/** Sums the positions of a view by group, each converted at its rate. */
function groupFigures(
  holdingContract: HoldingContract,
  groupBy: GroupingMode,
  valueIn: ValueIn,
  rateOf: (moneyValues: MoneyValues) => number | undefined,
): [string, GroupFigures][] {
  const aggregated = new Map<string, GroupFigures>()
  for (const position of Object.values(holdingContract.positions ?? {})) {
    const moneyValues = position.moneyValues?.[valueIn]
    if (!moneyValues) continue

    const { key, label } = allocationGroup(position, groupBy)
    const rate = rateOf(moneyValues)
    const group = aggregated.get(key) ?? { label, value: 0, gainOnDay: 0 }
    aggregated.set(key, {
      label: group.label,
      value: addKnown(group.value, convertAt(moneyValues.marketValue, rate)),
      gainOnDay: addKnown(
        group.gainOnDay,
        convertAt(moneyValues.gainOnDay, rate),
      ),
    })
  }
  return Array.from(aggregated.entries())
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
  return toSlices(
    groupFigures(holdingContract, groupBy, valueIn, () => 1),
    (key) => sliceIrr(holdingContract, groupBy, key, valueIn),
  )
}

/**
 * FX-aware variant of {@link transformToAllocationSlices} for the Net Worth
 * (wealth) view, where positions span multiple base currencies. Values are
 * taken from each position's BASE money values and converted to the display
 * currency via `fxRates[baseCurrencyCode]` — the same per-position rule
 * `useWealthSummary` applies — so the grouped allocation reconciles with the
 * rest of the wealth page rather than mixing raw currencies. A position whose
 * currency has no rate is not known, never valued at 1, so a foreign amount is
 * never charted or summed as if it were in the display currency.
 */
export function transformFxAllocationSlices(
  holdingContract: HoldingContract,
  groupBy: GroupingMode,
  fxRates: Record<string, number>,
): AllocationSlice[] {
  const groups = groupFigures(
    holdingContract,
    groupBy,
    ValueIn.BASE,
    ({ currency }) => fxRates[currency?.code],
  )
  // Suppress zero-value holdings (e.g. fully-exited positions) — they add
  // noise to the legend and render as invisible slices.
  return toSlices(
    groups.filter(([, { value }]) => value !== 0),
    (key) => sliceIrr(holdingContract, groupBy, key, ValueIn.BASE),
  )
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
  return slices.sort((a, b) => compareKnown(a.value, b.value, "desc"))
}

/**
 * Transform Holdings (with pre-calculated holdingGroups) into chart slices.
 * The IRR is the one the subtotal shows.
 */
export function transformHoldingsToAllocationSlices(
  holdings: Holdings,
  valueIn: ValueIn,
): AllocationSlice[] {
  return toSlices(
    Object.entries(holdings.holdingGroups ?? {}).map(([key, group]) => [
      key,
      {
        label: key,
        value: group.subTotals[valueIn].marketValue,
        gainOnDay: group.subTotals[valueIn].gainOnDay,
      },
    ]),
    (key) => holdings.holdingGroups[key].subTotals[valueIn].irr,
  )
}
