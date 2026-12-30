import type { LeftOut, LeftOutFigure, Position, Total } from "types/beancounter"
import { ValueIn } from "@components/features/holdings/GroupByOptions"
import { isPolicy } from "@lib/assets/assetUtils"
import { sumKnown } from "@lib/known"
import type { ValueInOption } from "types/constants"

/** What a service leaves out: null or absent when it is nothing, or none is sent. */
export type SentLeftOut = LeftOut[] | null | undefined

export const nameOf = ({ name, code }: LeftOut): string => name || code

/** Whether something is owed on it: it is worth less than nothing in its own currency or, without a value there, by its units. */
export const isDebt = ({
  moneyValues,
  quantityValues,
}: {
  moneyValues: { TRADE?: { marketValue: number | null } }
  quantityValues: { total: number }
}): boolean => (moneyValues.TRADE?.marketValue ?? quantityValues.total) < 0

/** Why `position` has no value: its own currency needs no rate, so there only a price can be missing. */
export function leftOutOf(position: Position): LeftOut {
  const { asset, moneyValues } = position
  const priced = (moneyValues.TRADE?.marketValue ?? null) !== null
  return {
    assetId: asset.id,
    code: asset.code,
    name: asset.name,
    reason: priced ? "NO_RATE" : "NO_PRICE",
    debt: isDebt(position),
  }
}

/** `names` as they read in a sentence. */
export const inWords = (names: string[]): string =>
  names.length < 2
    ? names.join()
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`

/** The names of what is left out, as they read in a sentence. */
export const namesOf = (leftOut: LeftOut[]): string =>
  inWords(leftOut.map(nameOf))

/** What a holding says where its price should be. */
export const missingPriceLabel = (
  moneyValues: Position["moneyValues"],
): string =>
  (moneyValues.TRADE?.priceData?.close ?? null) === null
    ? "No price"
    : "No exchange rate"

/** The figures a reason alone tells a holding is not in; any other is of one without a value. */
const FIGURES_OF: Partial<Record<LeftOut["reason"], LeftOutFigure[]>> = {
  NO_COST: ["GAIN"],
  NO_CHANGE: ["CHANGE"],
}

/** What `figure` leaves out of what is counted. */
const leftOutOfFigure = (
  leftOut: SentLeftOut,
  figure: LeftOutFigure,
): LeftOut[] =>
  (leftOut ?? []).filter(
    ({ figures, reason }) =>
      (figures ?? FIGURES_OF[reason])?.includes(figure) ?? true,
  )

/** What a value leaves out. A holding with no known cost or change is still in it. */
export const valueLeftOut = (leftOut: SentLeftOut): LeftOut[] =>
  leftOutOfFigure(leftOut, "VALUE")

/**
 * The debts a value leaves out. With one there is no value to show: the rest
 * alone would overstate what is held.
 */
export const debtsLeftOut = (leftOut: SentLeftOut): LeftOut[] =>
  valueLeftOut(leftOut).filter((item) => item.debt)

export const leavesOutDebt = (leftOut: SentLeftOut): boolean =>
  debtsLeftOut(leftOut).length > 0

/** `leftOut` beside a figure that is shown without a debt too: there that is left out like any other. */
export const namedOnly = (leftOut: SentLeftOut): LeftOut[] =>
  (leftOut ?? []).map((item) => ({ ...item, debt: false }))

/**
 * `leftOut` beside a figure next to a value, when the note on the value does not
 * say so: the figure leaves out more, or there is no value.
 */
const leftOutBeside = (leftOut: LeftOut[]): LeftOut[] =>
  leavesOutDebt(leftOut) || valueLeftOut(leftOut).length < leftOut.length
    ? namedOnly(leftOut)
    : []

/** What a gain or a return leaves out, unless the value beside it says so. */
export const gainLeftOut = (leftOut: SentLeftOut): LeftOut[] =>
  leftOutBeside(leftOutOfFigure(leftOut, "GAIN"))

/** What a change on the day leaves out, unless the value beside it says so. */
export const changeLeftOut = (leftOut: SentLeftOut): LeftOut[] =>
  leftOutBeside(changeWithout(leftOut))

/** What a change on the day leaves out, whatever is said beside it. */
export const changeWithout = (leftOut: SentLeftOut): LeftOut[] =>
  leftOutOfFigure(leftOut, "CHANGE")

/** The value when nothing is left out of it: only then is a share of it one to trade on. */
export const completeValue = ({
  marketValue,
  leftOut,
}: Pick<Total, "marketValue"> & { leftOut?: SentLeftOut }): number | null =>
  valueLeftOut(leftOut).length === 0 ? marketValue : null

/** Why a holding that has a value has no gain; null when it has one, or no value. */
export function missingGainLabel(
  { asset, moneyValues }: Pick<Position, "asset" | "moneyValues">,
  view: ValueInOption,
): string | null {
  const { marketValue, totalGain } = moneyValues[view]
  if (marketValue === null || totalGain !== null) return null
  return isPolicy(asset)
    ? "Gain not known: no contributions recorded"
    : "Gain not known: what was paid in is not known"
}

/** What some holdings come to, without the ones whose value is not known. */
export interface KnownPart {
  /** The holdings that count: those with a value. */
  counted: Position[]
  /** The others; none when the total is complete. */
  leftOut: LeftOut[]
  /** Null when all that is held is left out, or a debt is. */
  value: number | null
  /**
   * `figure` of each holding that counts, added up. A total and its gain are
   * so of the same holdings. Null when one of those is not known, none counts,
   * or all that is still held is left out.
   */
  sumOfHeld: (figure: (position: Position) => number | null) => number | null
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
  // What was sold is worth 0, which says nothing of what is still held.
  const holdsKnown = counted.some(
    (p) => p.quantityValues.total !== 0 || valueOf(p) !== 0,
  )
  const sumOfHeld: KnownPart["sumOfHeld"] = (figure) =>
    isComplete || holdsKnown ? sumKnown(counted.map(figure)) : null
  const value = leavesOutDebt(leftOut) ? null : sumOfHeld(valueOf)
  return { counted, leftOut, value, sumOfHeld }
}

/**
 * Known parts added up: null only when there are some and none is known, or
 * `leftOut`, what the parts leave out, has a debt in it.
 */
export function knownTotal(
  parts: (number | null)[],
  leftOut: LeftOut[] = [],
): number | null {
  if (leavesOutDebt(leftOut)) return null
  const known = parts.filter((part) => part !== null)
  return known.length === 0 && parts.length > 0 ? null : sumKnown(known)
}

/** The assets of several lists, each once: as a debt when it is one in any of them. */
export function mergeLeftOut(lists: SentLeftOut[]): LeftOut[] {
  const items = lists.flatMap((list) => list ?? [])
  const debts = items.filter((item) => item.debt)
  const byAsset = new Map(
    [...items, ...debts].map((item) => [item.assetId, item]),
  )
  return [...byAsset.values()]
}
