/**
 * The rules of the "Update values" screen: how the user's bank accounts and
 * private funds are grouped by institution, and what one section's Save does.
 * Which assets are listed, which are due and the window they are due by are
 * svc-data's; nothing here reads a date to decide them.
 */
import type {
  AssetCategoryId,
  AssetValuation,
  AssetValuations,
} from "types/beancounter"
import { compareByName } from "@lib/assets/assetUtils"
import {
  saveBalanceChanges,
  type BalanceAccount,
  type BalanceChange,
} from "@lib/assets/balanceChanges"
import { savePriceChanges, type PriceChange } from "@lib/assets/priceChanges"
import { confirmValuations } from "@utils/api/client/valuations"
import { countOf, formatDate, toErrorMessage, todayIso } from "@lib/formatters"

/** Heads the assets held with no institution. */
export const NO_INSTITUTION = "No institution"

const ACCOUNT: AssetCategoryId = "ACCOUNT"
const MUTUAL_FUND: AssetCategoryId = "MUTUAL FUND"

/** A bank account takes a new balance; a fund takes a new price. */
export const takesBalance = (asset: AssetValuation): boolean =>
  asset.category === ACCOUNT
export const takesPrice = (asset: AssetValuation): boolean =>
  asset.category === MUTUAL_FUND

/** The bank accounts among [assets], as their balance rows are loaded. */
export const valuationAccounts = (assets: AssetValuation[]): BalanceAccount[] =>
  assets
    .filter(takesBalance)
    .map((a) => ({ id: a.assetId, name: a.name, currency: a.currency }))

/** The ids of the funds among [assets], as their stored prices are loaded. */
export const valuationFundIds = (assets: AssetValuation[]): string[] =>
  assets.filter(takesPrice).map((a) => a.assetId)

/** The assets held with one institution, or with none. */
export interface ValuationSection {
  /** The institution's id; empty for the assets with none. */
  key: string
  name: string
  assets: AssetValuation[]
  /** How many of them svc-data flags as due. */
  dueCount: number
}

/**
 * One section per institution, by name, then the assets with no institution.
 * Each section lists its assets by name.
 */
export function valuationSections(
  assets: AssetValuation[],
): ValuationSection[] {
  const byKey = new Map<string, ValuationSection>()
  for (const asset of [...assets].sort(compareByName)) {
    const key = asset.institutionId ?? ""
    const section = byKey.get(key) ?? {
      key,
      name: asset.institutionName ?? NO_INSTITUTION,
      assets: [],
      dueCount: 0,
    }
    section.assets.push(asset)
    if (asset.due) section.dueCount += 1
    byKey.set(key, section)
  }
  return [...byKey.values()].sort(
    (a, b) =>
      Number(a.key === "") - Number(b.key === "") || compareByName(a, b),
  )
}

/**
 * A section can be saved once the current value of everything in it is on
 * show: its Save marks what was left alone as checked, and a value that never
 * loaded was not checked.
 */
export const sectionReady = (
  section: ValuationSection,
  balancesLoaded: boolean,
  pricesLoaded: boolean,
): boolean =>
  (balancesLoaded || !section.assets.some(takesBalance)) &&
  (pricesLoaded || !section.assets.some(takesPrice))

/** The day an asset's value was last set or confirmed. */
export const lastValued = (asset: AssetValuation): string =>
  asset.valuedAt ? formatDate(asset.valuedAt) : "never"

export const dueLabel = (dueCount: number): string =>
  dueCount > 0 ? `${dueCount} due` : "Up to date"

/** The window svc-data applied, as it sent it. */
export const staleWindowText = (staleDays: number): string =>
  `A value is due a fresh look after ${countOf(staleDays, "day")}.`

/** What a section's Save calls; passed in so a test can stand in for them. */
export interface SectionSaveDeps {
  saveBalances: (changes: BalanceChange[]) => Promise<void>
  savePrices: (
    changes: PriceChange[],
    nameOf: (assetId: string) => string,
  ) => Promise<void>
  confirm: (assetIds: string[]) => Promise<AssetValuations>
  /** The `yyyy-MM-dd` date a new price is written for. */
  today: string
}

const liveDeps = (): SectionSaveDeps => ({
  saveBalances: saveBalanceChanges,
  savePrices: savePriceChanges,
  confirm: confirmValuations,
  today: todayIso(),
})

export interface SectionSaveResult {
  /** The list after the confirm; undefined when nothing was confirmed. */
  valuations: AssetValuations | undefined
  /** Each write that failed, and a failed confirm. Empty when all went well. */
  errors: string[]
  confirmedCount: number
  /** A balance or price write was tried, so holdings may have moved. */
  wrote: boolean
}

/**
 * Saves one section: its changed balances, then its changed prices dated
 * today, then confirms every asset whose writes all landed, so an asset left
 * untouched still counts as checked. An asset with a failed write is not
 * confirmed. Balances post one request per portfolio and prices one per fund,
 * so one failure does not stop the others. Never throws: failures come back
 * in `errors`.
 */
export async function saveSection(
  section: ValuationSection,
  balanceChanges: BalanceChange[],
  priceChanges: PriceChange[],
  deps: SectionSaveDeps = liveDeps(),
): Promise<SectionSaveResult> {
  const names = new Map(section.assets.map((a) => [a.assetId, a.name]))
  const errors: string[] = []
  const failed = new Set<string>()

  const byPortfolio = new Map<string, BalanceChange[]>()
  for (const change of balanceChanges) {
    if (!names.has(change.row.account.id)) continue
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

  const wrote = byPortfolio.size > 0 || prices.length > 0
  const toConfirm = [...names.keys()].filter((id) => !failed.has(id))
  if (toConfirm.length === 0)
    return { valuations: undefined, errors, confirmedCount: 0, wrote }
  try {
    const valuations = await deps.confirm(toConfirm)
    return { valuations, errors, confirmedCount: toConfirm.length, wrote }
  } catch (err) {
    errors.push(
      `Could not mark the assets as checked: ${toErrorMessage(err, "try again")}`,
    )
    return { valuations: undefined, errors, confirmedCount: 0, wrote }
  }
}
