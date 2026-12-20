/**
 * The rules of the "Update values" screen: which of the user's bank accounts,
 * private funds and retirement funds are on show, which rows hold a value, and what the
 * page's Save writes and confirms. Which assets are listed, their order, which
 * are due and the window they are due by are svc-data's; nothing here sorts
 * the list or reads a date to decide them.
 */
import type { AssetValuation, Institution } from "types/beancounter"
import { MUTUAL_FUND_CATEGORY } from "@lib/assets/assetUtils"
import { institutionLabel, NO_INSTITUTION } from "@lib/assets/institutions"
import {
  saveBalanceChanges,
  saveUnitChanges,
  type UnitChange,
  type BalanceAccount,
  type BalanceChange,
  type BalanceEdit,
  type BalanceRow,
} from "@lib/assets/balanceChanges"
import {
  savePriceChanges,
  type PriceChange,
  type PriceEdit,
} from "@lib/assets/priceChanges"
import { confirmValuations } from "@utils/api/client/valuations"
import { countOf, formatDate, toErrorMessage, todayIso } from "@lib/formatters"

/**
 * An asset svc-data says is entered through its buckets (CPF) takes no value on
 * the row: its balance is set bucket by bucket in the balance dialog.
 */
export const takesBuckets = (asset: AssetValuation): boolean =>
  asset.entry === "EDIT"
/** A private fund takes a new price. */
export const takesPrice = (asset: AssetValuation): boolean =>
  !takesBuckets(asset) && asset.category === MUTUAL_FUND_CATEGORY
/** A bank account, or a retirement fund with no buckets, takes a new balance. */
export const takesBalance = (asset: AssetValuation): boolean =>
  !takesBuckets(asset) && !takesPrice(asset)

/**
 * Every asset, account or fund, as the portfolios that hold it are loaded: an
 * account's balance and a fund's value both come from where it is held.
 */
export const valuationHoldings = (assets: AssetValuation[]): BalanceAccount[] =>
  assets.map((a) => ({ id: a.assetId, name: a.name, currency: a.currency }))

/** The ids of the funds among [assets], as their stored prices are loaded. */
export const valuationFundIds = (assets: AssetValuation[]): string[] =>
  assets.filter(takesPrice).map((a) => a.assetId)

/**
 * [rows] in the user's own portfolios only: each asset's rows are kept where
 * svc-data lists the portfolio in its `portfolioIds`. A portfolio shared with
 * the user is never listed, so its rows are neither shown nor written; whose
 * a portfolio is, is svc-data's to say. Undefined while the rows have not
 * loaded.
 */
export function ownPortfolioRows(
  assets: AssetValuation[],
  rows: BalanceRow[] | undefined,
): BalanceRow[] | undefined {
  if (!rows) return undefined
  const own = new Map(
    assets.map((asset) => [asset.assetId, new Set(asset.portfolioIds)]),
  )
  return rows.filter((row) => own.get(row.account.id)?.has(row.portfolio.id))
}

/** What is on show, and how many zero balances were held back from it. */
export interface ShownValues {
  assets: AssetValuation[]
  /** The rows on show; undefined while they have not loaded. */
  rows: BalanceRow[] | undefined
  /** How many portfolio rows are hidden. */
  hiddenCount: number
}

/**
 * [assets] and [rows], in the order given, without each bank account row
 * whose balance is zero, and without an account left with no row on show. A
 * row is hidden only once the balances have loaded: one that never loaded is
 * unknown, not zero, and an account no portfolio holds has no zero to hide.
 * Zero is the loaded balance, never what was typed. A fund and its rows are
 * never hidden. What is hidden is also out of Save, which works from what is
 * on show.
 */
export function hideZeroBalances(
  assets: AssetValuation[],
  rows: BalanceRow[] | undefined,
): ShownValues {
  if (!rows) return { assets, rows, hiddenCount: 0 }
  const accounts = new Set(
    assets.filter(takesBalance).map((asset) => asset.assetId),
  )
  const shownRows = rows.filter(
    (row) => row.balance !== 0 || !accounts.has(row.account.id),
  )
  const held = new Set(rows.map((row) => row.account.id))
  const onShow = new Set(shownRows.map((row) => row.account.id))
  return {
    assets: assets.filter(
      (asset) => !held.has(asset.assetId) || onShow.has(asset.assetId),
    ),
    rows: shownRows,
    hiddenCount: rows.length - shownRows.length,
  }
}

/** The quiet line saying how many zero balances are hidden. */
export const hiddenBalancesText = (hiddenCount: number): string =>
  `${countOf(hiddenCount, "zero balance")} ${hiddenCount === 1 ? "is" : "are"} hidden`

/** The balance changes to rows on show: a hidden row is never written. */
export function changesOnShow<T extends { row: BalanceRow }>(
  changes: T[],
  rows: BalanceRow[] | undefined,
): T[] {
  const keys = new Set(rows?.map((row) => row.key))
  return changes.filter((change) => keys.has(change.row.key))
}

/**
 * The ids of the assets whose row holds a value: a balance typed against any
 * portfolio that holds it, or a price above zero. Whether the value differs
 * from the current one does not matter: typing the same figure says the row
 * was checked. A cleared input holds nothing.
 */
export function enteredAssetIds(
  rows: BalanceRow[],
  balanceEdits: Record<string, BalanceEdit>,
  priceEdits: Record<string, PriceEdit>,
): Set<string> {
  const entered = new Set<string>()
  for (const row of rows) {
    const target = parseFloat(balanceEdits[row.key]?.target ?? "")
    if (!isNaN(target)) entered.add(row.account.id)
  }
  for (const [assetId, { price }] of Object.entries(priceEdits)) {
    if (price !== "" && price > 0) entered.add(assetId)
  }
  return entered
}

/**
 * Save has something to do once a row on show holds a value, and may run once
 * the current values are on show: where every asset is held, and the price of
 * any fund.
 */
export const saveReady = (
  assets: AssetValuation[],
  entered: ReadonlySet<string>,
  holdingsLoaded: boolean,
  pricesLoaded: boolean,
): boolean =>
  holdingsLoaded &&
  (pricesLoaded || !assets.some(takesPrice)) &&
  assets.some((a) => entered.has(a.assetId))

/**
 * The assets a Save marks as valued today, in list order: each one on show
 * with a value [entered], unless a write for it [failed]. An asset left empty
 * is never confirmed.
 */
export const assetsToConfirm = (
  assets: AssetValuation[],
  entered: ReadonlySet<string>,
  failed: ReadonlySet<string>,
): string[] =>
  assets
    .map((a) => a.assetId)
    .filter((id) => entered.has(id) && !failed.has(id))

/** The assets held with one institution, or with none. */
export interface ValuationGroup {
  /** The institution's id; empty for the assets that have none. */
  key: string
  name: string
  /** The institution's country, as svc-data sent it; null for none. */
  country: string | null
  assets: AssetValuation[]
  /** How many of them svc-data marked due. */
  dueCount: number
}

/**
 * The assets by institution. A group stands where its first asset stood in
 * svc-data's order, which is oldest first, and its assets keep that order;
 * nothing is sorted here.
 */
export function valuationGroups(assets: AssetValuation[]): ValuationGroup[] {
  const groups = new Map<string, ValuationGroup>()
  for (const asset of assets) {
    const key = asset.institutionId ?? ""
    const group = groups.get(key) ?? {
      key,
      name: asset.institutionName ?? NO_INSTITUTION,
      country: asset.institutionCountry,
      assets: [],
      dueCount: 0,
    }
    group.assets.push(asset)
    if (asset.due) group.dueCount += 1
    groups.set(key, group)
  }
  return [...groups.values()]
}

/** Where an asset can be moved: an institution's id, or empty for none. */
export interface MoveTarget {
  key: string
  /** The institution's name and country, or no institution. */
  name: string
}

/**
 * Where [asset] can be moved, in svc-data's order: every institution but its
 * own, then no institution when it has one. svc-data clears an asset's
 * institution when it is sent a blank one.
 */
export function moveTargets(
  institutions: Institution[] | undefined,
  asset: AssetValuation,
): MoveTarget[] {
  const others = (institutions ?? [])
    .filter((i) => i.id !== asset.institutionId)
    .map((i) => ({ key: i.id, name: institutionLabel(i) }))
  return asset.institutionId
    ? [...others, { key: "", name: NO_INSTITUTION }]
    : others
}

/** Whether a move of [asset] to the group [key] would change anything. */
export const movesAsset = (asset: AssetValuation, key: string): boolean =>
  (asset.institutionId ?? "") !== key

/**
 * The rows of [rows] whose asset [takes] says yes to: an account's rows take a
 * balance, a fund's take units.
 */
export const rowsOf = (
  assets: AssetValuation[],
  rows: BalanceRow[],
  takes: (asset: AssetValuation) => boolean,
): BalanceRow[] => {
  const ids = new Set(assets.filter(takes).map((a) => a.assetId))
  return rows.filter((row) => ids.has(row.account.id))
}

/**
 * Where an asset can go among its group's on show: next to the one above or
 * below it, or past every other one to the top or the bottom.
 */
export interface Neighbours {
  /** The asset just above it; absent for the first. */
  above?: string
  /** The asset just below it; absent for the last. */
  below?: string
  /** The first asset, where it is not the one just above. */
  top?: string
  /** The last asset, where it is not the one just below. */
  bottom?: string
}

export function neighbours(
  group: ValuationGroup,
  asset: AssetValuation,
): Neighbours {
  const ids = group.assets.map((a) => a.assetId)
  const at = ids.indexOf(asset.assetId)
  const last = ids.length - 1
  return {
    ...(at > 0 && { above: ids[at - 1] }),
    ...(at >= 0 && at < last && { below: ids[at + 1] }),
    ...(at > 1 && { top: ids[0] }),
    ...(at >= 0 && at < last - 1 && { bottom: ids[last] }),
  }
}

/**
 * The ids of [moving]'s institution's assets in [listed], with [moving] put
 * beside [targetId]: below it when [moving] came from above, else above it,
 * the way a dragged row lands where it is dropped. Every asset of the
 * institution is sent, those hidden too, so none loses its place.
 */
export function orderWith(
  listed: AssetValuation[],
  moving: AssetValuation,
  targetId: string,
): string[] {
  const ids = listed
    .filter((a) => (a.institutionId ?? "") === (moving.institutionId ?? ""))
    .map((a) => a.assetId)
  const from = ids.indexOf(moving.assetId)
  const before = ids.indexOf(targetId)
  // A target outside the group, or a list read since, leaves the order as stored.
  if (from === -1 || before === -1) return ids
  const rest = ids.filter((id) => id !== moving.assetId)
  const target = rest.indexOf(targetId)
  const at = from <= before ? target + 1 : target
  return [...rest.slice(0, at), moving.assetId, ...rest.slice(at)]
}

/** Whether [moving] dropped on [target] reorders its group: another asset of it. */
export const reordersOnto = (
  moving: AssetValuation,
  target: AssetValuation,
): boolean =>
  moving.assetId !== target.assetId &&
  (moving.institutionId ?? "") === (target.institutionId ?? "")

/** Says the move of [name] did not happen, and why. */
export const moveFailedText = (name: string, err: unknown): string =>
  `${name} was not moved: ${toErrorMessage(err, "the update failed")}. It stays where it was.`

/** Whether each group is open, by its key. */
export type GroupsOpen = Record<string, boolean>

/**
 * [known], with each group not seen before added: open when it has a due
 * asset. A group already known keeps its state whatever the list now says, so
 * reading the list again never closes one. Returns [known] itself when no
 * group is new.
 */
export function groupsOpen(
  known: GroupsOpen,
  groups: ValuationGroup[],
): GroupsOpen {
  const added = groups.filter((group) => !(group.key in known))
  if (added.length === 0) return known
  return {
    ...known,
    ...Object.fromEntries(added.map((g) => [g.key, g.dueCount > 0])),
  }
}

export const groupToggled = (known: GroupsOpen, key: string): GroupsOpen => ({
  ...known,
  [key]: !known[key],
})

/** Every group on show opened, or closed. */
export const groupsAllSet = (
  known: GroupsOpen,
  groups: ValuationGroup[],
  open: boolean,
): GroupsOpen => ({
  ...known,
  ...Object.fromEntries(groups.map((g) => [g.key, open])),
})

export const groupsToggleText = (allOpen: boolean): string =>
  allOpen ? "Collapse all" : "Expand all"

/** The day an asset's value was last set or confirmed. */
export const lastValued = (asset: AssetValuation): string =>
  asset.valuedAt ? formatDate(asset.valuedAt) : "never"

export const dueLabel = (dueCount: number): string =>
  dueCount > 0 ? `${dueCount} due` : "Up to date"

/** The window svc-data applied, as it sent it. */
export const staleWindowText = (staleDays: number): string =>
  `A value is due a fresh look after ${countOf(staleDays, "day")}.`

/** What Save calls; passed in so a test can stand in for them. */
export interface ValuesSaveDeps {
  saveBalances: (changes: BalanceChange[]) => Promise<void>
  saveUnits: (changes: UnitChange[]) => Promise<void>
  savePrices: (
    changes: PriceChange[],
    nameOf: (assetId: string) => string,
  ) => Promise<void>
  confirm: (assetIds: string[]) => Promise<unknown>
  /** The `yyyy-MM-dd` date a new price is written for. */
  today: string
}

const liveDeps = (): ValuesSaveDeps => ({
  saveBalances: saveBalanceChanges,
  saveUnits: saveUnitChanges,
  savePrices: savePriceChanges,
  confirm: confirmValuations,
  today: todayIso(),
})

export interface ValuesSaveResult {
  /** Each write that failed, and a failed confirm. Empty when all went well. */
  errors: string[]
  confirmedCount: number
  /** A balance or price write was tried, so holdings may have moved. */
  wrote: boolean
}

/**
 * Each portfolio's share of [changes] saved by [save], one call per portfolio
 * so one failure does not stop the others. What failed is told and its assets
 * marked [failed]. Returns the changes tried.
 */
async function saveByPortfolio<T extends { row: BalanceRow }>(
  changes: T[],
  save: (changes: T[]) => Promise<void>,
  fallback: string,
  errors: string[],
  failed: Set<string>,
): Promise<T[]> {
  const byPortfolio = new Map<string, T[]>()
  for (const change of changes) {
    const id = change.row.portfolio.id
    byPortfolio.set(id, [...(byPortfolio.get(id) ?? []), change])
  }
  for (const group of byPortfolio.values()) {
    try {
      await save(group)
    } catch (err) {
      errors.push(toErrorMessage(err, fallback))
      for (const change of group) failed.add(change.row.account.id)
    }
  }
  return changes
}

/**
 * Saves the page: the changed balances of the [assets] on show, then their
 * changed prices dated today, then their changed units, then confirms what
 * {@link assetsToConfirm} names. Balances and units post one request per
 * portfolio and prices one per fund, so one failure does not stop the others.
 * Never throws: failures come back in `errors`.
 */
export async function saveValues(
  assets: AssetValuation[],
  balanceChanges: BalanceChange[],
  priceChanges: PriceChange[],
  unitChanges: UnitChange[],
  entered: ReadonlySet<string>,
  deps: ValuesSaveDeps = liveDeps(),
): Promise<ValuesSaveResult> {
  const names = new Map(assets.map((a) => [a.assetId, a.name]))
  const errors: string[] = []
  const failed = new Set<string>()
  const listed = <T extends { row: BalanceRow }>(changes: T[]): T[] =>
    changes.filter((c) => names.has(c.row.account.id))

  const balances = await saveByPortfolio(
    listed(balanceChanges),
    deps.saveBalances,
    "Failed to save balances",
    errors,
    failed,
  )

  const prices = priceChanges.filter((change) => names.has(change.assetId))
  for (const change of prices) {
    try {
      await deps.savePrices(
        [{ ...change, date: deps.today }],
        (assetId) => names.get(assetId) ?? assetId,
      )
    } catch (err) {
      errors.push(toErrorMessage(err, "Failed to save a price"))
      failed.add(change.assetId)
    }
  }

  // Units at no price would move the holding at no cost; the fund waits for one.
  const priced = listed(unitChanges).filter((change) => {
    if (change.price > 0) return true
    const assetId = change.row.account.id
    errors.push(
      `${names.get(assetId) ?? assetId} has no price: enter one to change its units`,
    )
    failed.add(assetId)
    return false
  })
  const units = await saveByPortfolio(
    priced,
    deps.saveUnits,
    "Failed to save units",
    errors,
    failed,
  )

  const wrote = balances.length > 0 || prices.length > 0 || units.length > 0
  const toConfirm = assetsToConfirm(assets, entered, failed)
  if (toConfirm.length === 0) return { errors, confirmedCount: 0, wrote }
  try {
    await deps.confirm(toConfirm)
    return { errors, confirmedCount: toConfirm.length, wrote }
  } catch (err) {
    errors.push(
      `Could not mark the assets as checked: ${toErrorMessage(err, "try again")}`,
    )
    return { errors, confirmedCount: 0, wrote }
  }
}
