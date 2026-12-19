/**
 * The rules of the "Update values" screen: which of the user's bank accounts
 * and private funds are on show, which rows hold a value, and what the
 * page's Save writes and confirms. Which assets are listed, their order, which
 * are due and the window they are due by are svc-data's; nothing here sorts
 * the list or reads a date to decide them.
 */
import type { AssetValuation } from "types/beancounter"
import { ACCOUNT_CATEGORY, MUTUAL_FUND_CATEGORY } from "@lib/assets/assetUtils"
import {
  saveBalanceChanges,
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
export function changesOnShow(
  changes: BalanceChange[],
  rows: BalanceRow[] | undefined,
): BalanceChange[] {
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
  entered: ReadonlySet<string>,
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
