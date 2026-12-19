/**
 * The rules of the "Update values" screen: which of the user's bank accounts
 * and private funds are on show, what the "No change" tick means, and what the
 * page's Save writes and confirms. Which assets are listed, their order, which
 * are due and the window they are due by are svc-data's; nothing here sorts
 * the list or reads a date to decide them.
 */
import type { AssetValuation } from "types/beancounter"
import { ACCOUNT_CATEGORY, MUTUAL_FUND_CATEGORY } from "@lib/assets/assetUtils"
import { NO_INSTITUTION } from "@lib/assets/institutions"
import {
  saveBalanceChanges,
  type BalanceAccount,
  type BalanceChange,
  type BalanceRow,
} from "@lib/assets/balanceChanges"
import { savePriceChanges, type PriceChange } from "@lib/assets/priceChanges"
import { confirmValuations } from "@utils/api/client/valuations"
import { countOf, formatDate, toErrorMessage, todayIso } from "@lib/formatters"

/** A bank account takes a new balance; a fund takes a new price. */
export const takesBalance = (asset: AssetValuation): boolean =>
  asset.category === ACCOUNT_CATEGORY
export const takesPrice = (asset: AssetValuation): boolean =>
  asset.category === MUTUAL_FUND_CATEGORY

/**
 * Every asset, account or fund, as the portfolios that hold it are loaded: an
 * account's balance and a fund's value both come from where it is held.
 */
export const valuationHoldings = (assets: AssetValuation[]): BalanceAccount[] =>
  assets.map((a) => ({ id: a.assetId, name: a.name, currency: a.currency }))

/** The ids of the funds among [assets], as their stored prices are loaded. */
export const valuationFundIds = (assets: AssetValuation[]): string[] =>
  assets.filter(takesPrice).map((a) => a.assetId)

/** The institution svc-data named for an asset, or that it has none. */
export const institutionOf = (asset: AssetValuation): string =>
  asset.institutionName ?? NO_INSTITUTION

/** The assets on show, and how many accounts were held back from them. */
export interface ShownAssets {
  assets: AssetValuation[]
  hiddenCount: number
}

/**
 * [assets], in the order given, without the bank accounts whose balance is
 * zero. An account is hidden only when its balances have loaded, at least one
 * portfolio holds it and every one of those balances is zero: a balance that
 * never loaded is unknown, not zero. Zero is the loaded balance, never what
 * was typed. A fund is never hidden. What is hidden is also out of Save, which
 * works from the assets on show.
 */
export function hideZeroBalanceAccounts(
  assets: AssetValuation[],
  rows: BalanceRow[] | undefined,
): ShownAssets {
  if (!rows) return { assets, hiddenCount: 0 }
  const held = new Set<string>()
  const funded = new Set<string>()
  for (const row of rows) {
    held.add(row.account.id)
    if (row.balance !== 0) funded.add(row.account.id)
  }
  const shown = assets.filter(
    (asset) =>
      !takesBalance(asset) ||
      !held.has(asset.assetId) ||
      funded.has(asset.assetId),
  )
  return { assets: shown, hiddenCount: assets.length - shown.length }
}

/** The quiet line saying how many accounts are hidden. */
export const hiddenAccountsText = (hiddenCount: number): string =>
  `${countOf(hiddenCount, "account")} with a zero balance ${hiddenCount === 1 ? "is" : "are"} hidden`

/** The ids of the assets given a new balance, in any portfolio, or a new price. */
export const changedAssetIds = (
  balanceChanges: BalanceChange[],
  priceChanges: PriceChange[],
): Set<string> =>
  new Set([
    ...balanceChanges.map((change) => change.row.account.id),
    ...priceChanges.map((change) => change.assetId),
  ])

/**
 * [ticked] with the asset's "No change" tick flipped. An asset whose value was
 * changed cannot be ticked: a row is changed or unchanged, never both.
 */
export function toggleTick(
  ticked: ReadonlySet<string>,
  assetId: string,
  changed: ReadonlySet<string>,
): Set<string> {
  const next = new Set(ticked)
  if (!next.delete(assetId) && !changed.has(assetId)) next.add(assetId)
  return next
}

/** [ticked] once the asset is typed into, which takes its tick away. */
export const clearTick = (
  ticked: ReadonlySet<string>,
  assetId: string,
): ReadonlySet<string> =>
  ticked.has(assetId)
    ? new Set([...ticked].filter((id) => id !== assetId))
    : ticked

/**
 * Save has something to do once a row on show is changed or ticked, and may
 * run once the current values are on show: where every asset is held, and the
 * price of any fund.
 */
export const saveReady = (
  assets: AssetValuation[],
  changed: ReadonlySet<string>,
  ticked: ReadonlySet<string>,
  holdingsLoaded: boolean,
  pricesLoaded: boolean,
): boolean =>
  holdingsLoaded &&
  (pricesLoaded || !assets.some(takesPrice)) &&
  assets.some((a) => changed.has(a.assetId) || ticked.has(a.assetId))

/**
 * The assets a Save marks as valued today, in list order: each one on show
 * that the user acted on. That is a changed asset whose writes all landed, or
 * one ticked as unchanged. An asset left alone is never confirmed, nor is one
 * with a failed write, ticked or not.
 */
export const assetsToConfirm = (
  assets: AssetValuation[],
  changed: ReadonlySet<string>,
  failed: ReadonlySet<string>,
  ticked: ReadonlySet<string>,
): string[] =>
  assets
    .map((a) => a.assetId)
    .filter((id) => !failed.has(id) && (changed.has(id) || ticked.has(id)))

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
 * Saves the page: the changed balances of the [assets] on show, then their
 * changed prices dated today, then confirms what {@link assetsToConfirm}
 * names. Balances post one request per portfolio and prices one per fund, so
 * one failure does not stop the others. Never throws: failures come back in
 * `errors`.
 */
export async function saveValues(
  assets: AssetValuation[],
  balanceChanges: BalanceChange[],
  priceChanges: PriceChange[],
  ticked: ReadonlySet<string>,
  deps: ValuesSaveDeps = liveDeps(),
): Promise<ValuesSaveResult> {
  const names = new Map(assets.map((a) => [a.assetId, a.name]))
  const errors: string[] = []
  const failed = new Set<string>()

  const balances = balanceChanges.filter((c) => names.has(c.row.account.id))
  const byPortfolio = new Map<string, BalanceChange[]>()
  for (const change of balances) {
    const id = change.row.portfolio.id
    byPortfolio.set(id, [...(byPortfolio.get(id) ?? []), change])
  }
  for (const changes of byPortfolio.values()) {
    try {
      await deps.saveBalances(changes)
    } catch (err) {
      errors.push(toErrorMessage(err, "Failed to save balances"))
      for (const change of changes) failed.add(change.row.account.id)
    }
  }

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

  const wrote = balances.length > 0 || prices.length > 0
  const toConfirm = assetsToConfirm(
    assets,
    changedAssetIds(balances, prices),
    failed,
    ticked,
  )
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
