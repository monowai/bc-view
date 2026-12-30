import type {
  HoldingContract,
  Holdings,
  LeftOut,
  Position,
  Total,
} from "types/beancounter"
import { GroupBy, ValueIn } from "@components/features/holdings/GroupByOptions"
import { propertyPathToApiValue } from "types/constants"
import { totalsViewOf } from "../holdings/calculateHoldings"
import { compareKnown, percentOf, timesKnown } from "../known"
import { knownTotal, leftOutOf, mergeLeftOut, valueLeftOut } from "../leftOut"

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
  /** Null when there is none. */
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
const TABLE_GROUP_BY: Record<Exclude<GroupingMode, "asset">, GroupBy> = {
  category: GroupBy.ASSET_CLASS,
  sector: GroupBy.SECTOR,
  market: GroupBy.MARKET,
}

type GroupFigures = Pick<
  AllocationSlice,
  "label" | "value" | "gainOnDay" | "irr" | "leftOut"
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
function toSlices(groups: [string, GroupFigures][]): AllocationSlice[] {
  if (groups.every(([, { value }]) => value === 0)) return []
  const total = slicesTotal(groups.map(([, group]) => group))
  return groups
    .map(([key, group], index) => ({
      ...group,
      key,
      percentage: percentOf(group.value, total),
      color: getColor(key, index),
    }))
    .sort((a, b) => compareKnown(a.value, b.value, "desc"))
}

/** What `total` says of a slice. */
const figuresOf = (
  label: string,
  { marketValue, gainOnDay, irr, leftOut }: SliceTotal,
): GroupFigures => ({
  label,
  value: marketValue,
  gainOnDay,
  irr,
  leftOut: valueLeftOut(leftOut),
})

type SliceTotal = Pick<Total, "marketValue" | "gainOnDay" | "irr" | "leftOut">

/** A holding on its own. */
const holdingFigures = (
  position: Position,
  valueIn: ValueIn,
): [string, GroupFigures] => {
  const { asset, moneyValues } = position
  const values = moneyValues[valueIn]
  const leftOut = values.marketValue === null ? [leftOutOf(position)] : []
  return [asset.code, figuresOf(asset.name, { ...values, leftOut })]
}

/**
 * Transform aggregated holdings from backend into chart slices.
 * The backend has already aggregated positions across all portfolios, and
 * totalled each group of them.
 */
export function transformToAllocationSlices(
  holdingContract: HoldingContract,
  groupBy: GroupingMode,
  valueIn: ValueIn,
): AllocationSlice[] {
  if (groupBy === "asset") {
    const totalsIn = totalsViewOf(holdingContract, valueIn)
    return toSlices(
      Object.values(holdingContract.positions).map((position) =>
        holdingFigures(position, totalsIn),
      ),
    )
  }
  const groups =
    holdingContract.groupTotals?.[
      propertyPathToApiValue(TABLE_GROUP_BY[groupBy])
    ]
  return toSlices(
    Object.entries(groups ?? {}).map(([key, { all }]) => [
      key,
      figuresOf(key, all[valueIn]),
    ]),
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
      { label: category, value, gainOnDay: 0, irr: null, leftOut: [] },
    ]),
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
    Object.entries(holdings.holdingGroups ?? {}).map(([key, { subTotals }]) => [
      key,
      figuresOf(key, subTotals[valueIn]),
    ]),
  )
}
