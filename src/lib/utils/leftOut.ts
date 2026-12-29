import type { LeftOut, Position, Total } from "types/beancounter"
import { ValueIn } from "@components/features/holdings/GroupByOptions"
import { holdsCash, isPolicy } from "@lib/assets/assetUtils"
import { lessKnown, partOf, sumKnown } from "@lib/known"
import type { ValueInOption } from "types/constants"

/** What a service leaves out: null or absent when it is nothing, or an older one does not say. */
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

const NO_COST = "NO_COST"
const NO_CHANGE = "NO_CHANGE"

/** What a value leaves out. A holding with no known cost or change is still in it. */
export const valueLeftOut = (leftOut: SentLeftOut): LeftOut[] =>
  (leftOut ?? []).filter(
    ({ reason }) => reason !== NO_COST && reason !== NO_CHANGE,
  )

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
  leftOutBeside((leftOut ?? []).filter(({ reason }) => reason !== NO_CHANGE))

/**
 * What a change on the day leaves out, unless the value beside it says so.
 * `leftOut` is that of the change itself: see {@link withoutKnownCost}.
 */
export const changeLeftOut = (leftOut: SentLeftOut): LeftOut[] =>
  leftOutBeside(leftOut ?? [])

/**
 * What a change on the day is known to leave out, by the list of all figures:
 * that NO_COST leaves a holding out of the gain says nothing of its change.
 */
export const withoutKnownCost = (leftOut: SentLeftOut): LeftOut[] =>
  (leftOut ?? []).filter(({ reason }) => reason !== NO_COST)

/** The value when nothing is left out of it: only then is a share of it one to trade on. */
export const completeValue = ({
  marketValue,
  leftOut,
}: Pick<Total, "marketValue"> & { leftOut?: SentLeftOut }): number | null =>
  valueLeftOut(leftOut).length === 0 ? marketValue : null

/** A holding that is counted by value, and not in the gain. */
export const withoutCost = ({ asset }: Position): LeftOut => ({
  assetId: asset.id,
  code: asset.code,
  name: asset.name,
  reason: NO_COST,
})

/**
 * Whether what a holding cost, paid and gained in `view` is all known. Nothing
 * shown counts what was paid into a cash account, so that is not asked for.
 */
export function hasKnownGain(
  { asset, moneyValues }: Pick<Position, "asset" | "moneyValues">,
  view: ValueInOption,
): boolean {
  const { totalGain, purchases } = moneyValues[view]
  return totalGain !== null && (purchases !== null || holdsCash(asset))
}

/** A holding that is counted, and not in the change on the day. */
const withoutChange = (position: Position, view: ValueInOption): LeftOut => ({
  ...withoutCost(position),
  reason: hasKnownGain(position, view) ? NO_CHANGE : NO_COST,
})

/**
 * `leftOut` as svc-position sends it with the totals of `positions` in `view`.
 * An older one says NO_COST of a holding too that only the change on the day
 * leaves out: told apart here, so that the gain, which counts it, does not name it.
 */
export function readLeftOut(
  leftOut: LeftOut[] | undefined,
  positions: Position[],
  view: ValueInOption,
): LeftOut[] | undefined {
  const byId = new Map(positions.map((p) => [p.asset.id, p]))
  return leftOut?.map((item) => {
    const holding = byId.get(item.assetId)
    return item.reason === NO_COST &&
      holding &&
      !holdsCash(holding.asset) &&
      holding.moneyValues[view].gainOnDay === null
      ? withoutChange(holding, view)
      : item
  })
}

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
   * so of the same holdings. Null when one of those is not known, or none
   * counts.
   */
  sum: (figure: (position: Position) => number | null) => number | null
  /** {@link sum} of a figure only what is held has: null when that is all left out. */
  sumOfHeld: KnownPart["sum"]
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
  const sum: KnownPart["sum"] = (figure) =>
    isComplete || counted.length > 0 ? sumKnown(counted.map(figure)) : null
  // What was sold is worth 0, which says nothing of what is still held.
  const holdsKnown = counted.some(
    (p) => p.quantityValues.total !== 0 || valueOf(p) !== 0,
  )
  const sumOfHeld: KnownPart["sum"] = (figure) =>
    isComplete || holdsKnown ? sum(figure) : null
  const value = leavesOutDebt(leftOut) ? null : sumOfHeld(valueOf)
  return { counted, leftOut, value, sum, sumOfHeld }
}

/**
 * How far a holding moved on the day, as a fraction: what its price did. Not
 * known for a balance stated again that day, which moves while its price does
 * not. Undefined when it has no price data.
 */
export const dayPercentOf = (
  {
    moneyValues,
    restatedOnDay,
  }: Pick<Position, "moneyValues" | "restatedOnDay">,
  view: ValueInOption,
): number | null | undefined =>
  restatedOnDay ? null : moneyValues[view].priceData?.changePercent

/** What some holdings gained on the day, and which of them that leaves out. */
export interface DayChange {
  gainOnDay: number | null
  /** The gain as a fraction of the value before it, cash included. */
  changePercent: number | null
  /** Why it is of fewer holdings than the value beside it; empty when it is not. */
  gainOnDayLeftOut: LeftOut[]
}

/**
 * What `positions` gained on the day in `view`, as svc-position works it out:
 * cash gains nothing, and a balance stated today changed by an amount of
 * which nobody recorded how much was paid in, so it is left out by name. So is
 * one without a change that svc-position leaves out of its total: `sent`, as
 * when its price is too old. Not known when a holding that counts has no
 * previous price.
 */
export function dayChangeOf(
  positions: Position[],
  view: ValueIn,
  sent?: SentLeftOut,
  figure: (
    key: "marketValue" | "gainOnDay",
    position: Position,
  ) => number | null = (key, { moneyValues }) => moneyValues[view][key],
): DayChange {
  const investments = positions.filter(({ asset }) => !holdsCash(asset))
  const valueOf = (p: Position): number | null => figure("marketValue", p)
  const sentIds = new Set(sent?.map((item) => item.assetId))
  const isUnmeasured = (p: Position): boolean => {
    if (valueOf(p) === null) return false
    if (p.restatedOnDay) return true
    if (p.moneyValues[view].gainOnDay !== null) return false
    // An older svc-position does not say that a balance was restated: its
    // change and its cost are then both not known.
    return (
      sentIds.has(p.asset.id) ||
      (p.restatedOnDay === undefined && !hasKnownGain(p, view))
    )
  }
  const counted = knownPart(investments, view, (p) =>
    isUnmeasured(p) ? null : valueOf(p),
  )
  const gainOnDay = counted.sumOfHeld((p) => figure("gainOnDay", p))
  const unvalued = positions.filter((p) => valueOf(p) === null).map(leftOutOf)
  const unmeasured = investments
    .filter(isUnmeasured)
    .map((p) => withoutChange(p, view))
  const measured = positions.filter((p) => !isUnmeasured(p))
  return {
    gainOnDay,
    changePercent: partOf(
      gainOnDay,
      lessKnown(knownPart(measured, view, valueOf).value, gainOnDay),
    ),
    gainOnDayLeftOut:
      unmeasured.length > 0 || leavesOutDebt(unvalued)
        ? namedOnly([...unvalued, ...unmeasured])
        : [],
  }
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
