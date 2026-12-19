import { useState } from "react"
import useSwr from "swr"
import { Asset, AssetPositionsResponse, Portfolio } from "types/beancounter"
import {
  calculateCashAdjustment,
  CashBalanceAdjustment,
} from "@lib/trns/tradeUtils"
import {
  balanceAdjustmentTrn,
  balanceAdjustmentTypes,
  CashType,
} from "@lib/trns/cashFormHelpers"
import { compareByName, getAssetCurrency } from "@lib/assets/assetUtils"
import { assetsKey, getAssetPositions } from "@utils/api/client/assets"
import { createTrns } from "@utils/api/client/trns"
import { readServerMessage } from "@utils/api/client/request"

/** A bank account, as far as setting its balance needs it. */
export interface BalanceAccount {
  id: string
  name: string
  currency: string
}

export const balanceAccount = (asset: Asset): BalanceAccount => ({
  id: asset.id,
  name: asset.name,
  currency: getAssetCurrency(asset),
})

/**
 * One asset's holding in one portfolio that holds it. `balance` is the
 * quantity held: a bank account's balance, a fund's units.
 */
export interface BalanceRow {
  key: string
  account: BalanceAccount
  portfolio: Portfolio
  currency: string
  balance: number
  /**
   * The holding's market value in the asset's trade currency, as svc-position
   * worked it out. Absent when it sent no valued position.
   */
  value?: { amount: number; currency: string }
}

/** What was entered for a row: its new balance and the trn type chosen to reach it. */
export interface BalanceEdit {
  target: string
  chosenType: CashType["value"] | null
}

export interface BalanceChange {
  row: BalanceRow
  adjustment: CashBalanceAdjustment
  options: CashType[]
  type: CashType["value"]
}

export interface LoadedBalances {
  rows: BalanceRow[]
}

/** Every account × portfolio holding, by account name then portfolio name. */
async function loadBalanceRows(
  accounts: BalanceAccount[],
): Promise<LoadedBalances> {
  const held = await Promise.all(
    accounts.map(async (account) => {
      const response = await getAssetPositions(account.id)
      if (!response.ok) {
        throw new Error(`Failed to load balances for ${account.name}`)
      }
      const body: AssetPositionsResponse = await response.json()
      // A composite balance has no portfolio to post to, so it is not a row.
      const positions = body.data.flatMap(
        ({ portfolio, position, balance }) => {
          if (!portfolio) return []
          const trade = position?.moneyValues?.TRADE
          const value = trade && {
            amount: trade.marketValue,
            currency: trade.currency.code,
          }
          return [{ portfolio, balance, ...(value && { value }) }]
        },
      )
      return { account, positions }
    }),
  )
  const rows = held
    .flatMap(({ account, positions }) =>
      positions.map((p) => ({
        key: `${account.id}:${p.portfolio.id}`,
        account,
        portfolio: p.portfolio,
        currency: account.currency,
        balance: p.balance,
        ...(p.value && { value: p.value }),
      })),
    )
    .sort(
      (a, b) =>
        compareByName(a.account, b.account) ||
        compareByName(a.portfolio, b.portfolio),
    )
  return { rows }
}

/**
 * The balance rows of [accounts], and `refresh`, which stores a fresh read. Keyed by
 * each account's id, name and currency, sorted, so the same accounts in any order
 * share one cache entry and an edited name or currency reads the rows again.
 */
export function useBalanceRows(accounts: BalanceAccount[]): {
  loaded: LoadedBalances | undefined
  error: Error | undefined
  refresh: () => Promise<unknown>
} {
  const { data, error, mutate } = useSwr<LoadedBalances, Error>(
    accounts.length
      ? [
          `${assetsKey}/balances`,
          ...accounts.map((a) => `${a.id}:${a.currency}:${a.name}`).sort(),
        ]
      : null,
    () => loadBalanceRows(accounts),
    { revalidateOnFocus: false },
  )
  return {
    loaded: data,
    error,
    // Hand SWR the fresh read: a bare mutate() can resolve to the cached rows. SWR
    // calls the function only when there is a key, so no accounts means no request.
    refresh: () =>
      mutate(() => loadBalanceRows(accounts), { revalidate: false }),
  }
}

/** The rows to show: zero balances only when asked, and any row being edited. */
export const shownBalanceRows = (
  rows: BalanceRow[],
  edits: Record<string, BalanceEdit>,
  showZero: boolean,
): BalanceRow[] =>
  rows.filter((row) => showZero || row.balance !== 0 || row.key in edits)

/**
 * Each row whose entered balance differs from its current one, with the trn type that
 * moves it there. A cleared input, or the current balance, is no change.
 */
export const balanceChanges = (
  rows: BalanceRow[],
  edits: Record<string, BalanceEdit>,
): BalanceChange[] =>
  rows.flatMap((row) => {
    const edit = edits[row.key]
    const target = parseFloat(edit?.target ?? "")
    if (isNaN(target) || target === row.balance) return []
    const adjustment = calculateCashAdjustment(row.balance, target)
    const { options, type } = balanceAdjustmentTypes(
      adjustment.type === "DEPOSIT" ? "in" : "out",
      edit?.chosenType ?? null,
    )
    return [{ row, adjustment, options, type }]
  })

/**
 * The balances entered against [rows]: which rows show, and the changes they make. A
 * row typed into stays shown, so no entered change is ever hidden.
 */
export function useBalanceEdits(rows: BalanceRow[]): {
  edits: Record<string, BalanceEdit>
  edit: (key: string, patch: Partial<BalanceEdit>) => void
  showZero: boolean
  setShowZero: (show: boolean) => void
  shown: BalanceRow[]
  zeroCount: number
  changes: BalanceChange[]
  changeByKey: Map<string, BalanceChange>
  clear: () => void
} {
  const [edits, setEdits] = useState<Record<string, BalanceEdit>>({})
  const [showZero, setShowZero] = useState(false)
  const changes = balanceChanges(rows, edits)
  return {
    edits,
    edit: (key, patch) =>
      setEdits((prev) => ({
        ...prev,
        [key]: { ...(prev[key] ?? { target: "", chosenType: null }), ...patch },
      })),
    showZero,
    setShowZero,
    shown: shownBalanceRows(rows, edits, showZero),
    zeroCount: rows.filter((row) => row.balance === 0).length,
    changes,
    changeByKey: new Map(changes.map((c) => [c.row.key, c])),
    clear: () => setEdits({}),
  }
}

/**
 * Posts the changes, one request per portfolio carrying that portfolio's rows. A
 * failure names the portfolio; the portfolios before it have landed.
 */
export async function saveBalanceChanges(
  changes: BalanceChange[],
): Promise<void> {
  const byPortfolio = new Map<
    string,
    { portfolio: Portfolio; data: Record<string, unknown>[] }
  >()
  for (const { row, adjustment, type } of changes) {
    const entry = byPortfolio.get(row.portfolio.id) ?? {
      portfolio: row.portfolio,
      data: [],
    }
    entry.data.push(
      balanceAdjustmentTrn({
        assetId: row.account.id,
        trnType: type,
        amount: adjustment.amount,
        currency: row.currency,
        comments: `Set ${row.account.name} balance to ${row.currency} ${adjustment.newBalance.toFixed(2)}`,
      }),
    )
    byPortfolio.set(row.portfolio.id, entry)
  }
  for (const { portfolio, data } of byPortfolio.values()) {
    const response = await createTrns({ portfolioId: portfolio.id, data })
    if (!response.ok) {
      const reason = await readServerMessage(response)
      throw new Error(
        `Failed to set balances in ${portfolio.name}${reason ? `: ${reason}` : ""}`,
      )
    }
  }
}
