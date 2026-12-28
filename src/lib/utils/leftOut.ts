import type { LeftOut, Position } from "types/beancounter"
import { ValueIn } from "@components/features/holdings/GroupByOptions"
import { sumKnown } from "@lib/known"

/** Why `position` has no value: its own currency needs no rate, so there only a price can be missing. */
export function leftOutOf({ asset, moneyValues }: Position): LeftOut {
  const priced = (moneyValues.TRADE?.marketValue ?? null) !== null
  return {
    assetId: asset.id,
    code: asset.code,
    name: asset.name,
    reason: priced ? "NO_RATE" : "NO_PRICE",
  }
}

/** What a holding says where its price should be. */
export const missingPriceLabel = (
  moneyValues: Position["moneyValues"],
): string =>
  (moneyValues.TRADE?.priceData?.close ?? null) === null
    ? "No price"
    : "No exchange rate"

/** What some holdings come to, without the ones whose value is not known. */
export interface KnownPart {
  /** The holdings that count: those with a value. */
  counted: Position[]
  /** The others; none when the total is complete. */
  leftOut: LeftOut[]
  /** Null when all that is held is left out. */
  value: number | null
  /**
   * `figure` of each holding that counts, added up. A total and its gain are
   * so of the same holdings. Null when one of those is not known, or none
   * counts.
   */
  sum: (
    figure: (position: Position) => number | null,
    of?: Position[],
  ) => number | null
}

/**
 * The part of `positions` that is known, by `valueOf` or their value in
 * `view`, as svc-position totals it.
 */
export function knownPart(
  positions: Position[],
  view: ValueIn,
  valueOf: (position: Position) => number | null = (position) =>
    position.moneyValues[view].marketValue,
): KnownPart {
  const counted = positions.filter((p) => valueOf(p) !== null)
  const leftOut = positions.filter((p) => valueOf(p) === null).map(leftOutOf)
  const isComplete = leftOut.length === 0
  const sum: KnownPart["sum"] = (figure, of = counted) =>
    isComplete || counted.length > 0 ? sumKnown(of.map(figure)) : null
  // What was sold is worth 0, which says nothing of what is still held.
  const holdsKnown = counted.some(
    (p) => p.quantityValues.total !== 0 || valueOf(p) !== 0,
  )
  return {
    counted,
    leftOut,
    value: isComplete || holdsKnown ? sum(valueOf) : null,
    sum,
  }
}

/** Known parts added up: null only when there are some and none is known. */
export function knownTotal(parts: (number | null)[]): number | null {
  const known = parts.filter((part) => part !== null)
  return known.length === 0 && parts.length > 0 ? null : sumKnown(known)
}

/** The assets of several lists, each once. A list never sent leaves out none. */
export function mergeLeftOut(lists: (LeftOut[] | undefined)[]): LeftOut[] {
  const byAsset = new Map(
    lists.flatMap((list) => list ?? []).map((item) => [item.assetId, item]),
  )
  return [...byAsset.values()]
}
