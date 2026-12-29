import { HoldingContract, Holdings, LeftOut, Position } from "types/beancounter"
import { GroupBy, ValueIn } from "@components/features/holdings/GroupByOptions"
import {
  getGroupKey,
  groupIrr,
  totalsViewOf,
} from "../holdings/calculateHoldings"
import { compareKnown, percentOf, timesKnown } from "../known"
import {
  dayChangeOf,
  knownPart,
  knownTotal,
  mergeLeftOut,
  valueLeftOut,
} from "../leftOut"

export type GroupingMode = "category" | "asset" | "market" | "sector"

export interface AllocationSlice {
  [key: string]: string | number | null | LeftOut[] // Index signature for Recharts compatibility
  key: string
  label: string
  /** The known part of it; null when that is nothing, or a debt is left out. */
  value: number | null
  /** Of the known total; null for every slice when there is none above zero. */
  percentage: number | null
  color: string
  gainOnDay: number | null
  /** Null when there is none, or an older svc-position sends none. */
  irr: number | null
  /** Holdings in it whose value is not known. */
  leftOut: LeftOut[]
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

type GroupFigures = Pick<
  AllocationSlice,
  "label" | "value" | "gainOnDay" | "leftOut"
>

/** What `slices` come to; null when one of them leaves out a debt. */
export const slicesTotal = (
  slices: Pick<AllocationSlice, "value" | "leftOut">[],
): number | null =>
  knownTotal(
    slices.map((slice) => slice.value),
    mergeLeftOut(slices.map((slice) => slice.leftOut)),
  )

/** The slices of `groups`, largest first; none when every one is worth nothing. */
function toSlices(
  groups: [string, GroupFigures][],
  irrOf: (key: string) => number | null,
): AllocationSlice[] {
  if (groups.every(([, { value }]) => value === 0)) return []
  const total = slicesTotal(groups.map(([, group]) => group))
  return groups
    .map(([key, group], index) => ({
      ...group,
      key,
      percentage: percentOf(group.value, total),
      color: getColor(key, index),
      irr: irrOf(key),
    }))
    .sort((a, b) => compareKnown(a.value, b.value, "desc"))
}

/** Sums the positions of a view by group. */
function groupFigures(
  holdingContract: HoldingContract,
  groupBy: GroupingMode,
  valueIn: ValueIn,
): [string, GroupFigures][] {
  const groups = new Map<string, { label: string; positions: Position[] }>()
  for (const position of Object.values(holdingContract.positions ?? {})) {
    if (!position.moneyValues?.[valueIn]) continue
    const { key, label } = allocationGroup(position, groupBy)
    const group = groups.get(key) ?? { label, positions: [] }
    group.positions.push(position)
    groups.set(key, group)
  }
  return Array.from(groups, ([key, { label, positions }]) => {
    const known = knownPart(positions, valueIn)
    return [
      key,
      {
        label,
        value: known.value,
        gainOnDay: dayChangeOf(
          positions,
          valueIn,
          holdingContract.totals?.[valueIn]?.leftOut,
        ).gainOnDay,
        leftOut: known.leftOut,
      },
    ]
  })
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
  const totalsIn = totalsViewOf(holdingContract, valueIn)
  return toSlices(groupFigures(holdingContract, groupBy, totalsIn), (key) =>
    sliceIrr(holdingContract, groupBy, key, totalsIn),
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
  return toSlices(
    breakdown.map(({ category, value }) => [
      category,
      { label: category, value, gainOnDay: 0, leftOut: [] },
    ]),
    () => null,
  )
}

/** The slices in another currency. */
export const slicesAtRate = (
  slices: AllocationSlice[],
  rate: number,
): AllocationSlice[] =>
  slices.map((slice) => ({
    ...slice,
    value: timesKnown(slice.value, rate),
    gainOnDay: timesKnown(slice.gainOnDay, rate),
  }))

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
        leftOut: valueLeftOut(group.subTotals[valueIn].leftOut),
      },
    ]),
    (key) => holdings.holdingGroups[key].subTotals[valueIn].irr,
  )
}
