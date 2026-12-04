import useSwr from "swr"
import { Asset, Portfolio } from "types/beancounter"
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

/** One bank account's balance in one portfolio that holds it. */
export interface BalanceRow {
  key: string
  account: Asset
  portfolio: Portfolio
  currency: string
  balance: number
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
  /** Accounts that no portfolio holds, so they have no row. */
  notHeld: Asset[]
}

/** Every account × portfolio holding, by account name then portfolio name. */
export async function loadBalanceRows(
  accounts: Asset[],
): Promise<LoadedBalances> {
  const held = await Promise.all(
    accounts.map(async (account) => {
      const response = await getAssetPositions(account.id)
      if (!response.ok) {
        throw new Error(`Failed to load balances for ${account.name}`)
      }
      const body: {
        data: { portfolio: Portfolio | null; balance: number }[]
      } = await response.json()
      // A composite balance has no portfolio to post to, so it is not a row.
      const positions = body.data.flatMap(({ portfolio, balance }) =>
        portfolio ? [{ portfolio, balance }] : [],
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
        currency: getAssetCurrency(account),
        balance: p.balance,
      })),
    )
    .sort(
      (a, b) =>
        compareByName(a.account, b.account) ||
        compareByName(a.portfolio, b.portfolio),
    )
  const notHeld = held
    .filter(({ positions }) => positions.length === 0)
    .map(({ account }) => account)
  return { rows, notHeld }
}

/**
 * The balance rows of [accounts], and `refresh`, which stores a fresh read. Keyed by
 * account ids, so a fresh array of the same accounts does not reload.
 */
export function useBalanceRows(accounts: Asset[]): {
  loaded: LoadedBalances | undefined
  error: Error | undefined
  refresh: () => Promise<unknown>
} {
  const { data, error, mutate } = useSwr<LoadedBalances, Error>(
    accounts.length
      ? [`${assetsKey}/balances`, ...accounts.map((a) => a.id)]
      : null,
    () => loadBalanceRows(accounts),
    { revalidateOnFocus: false },
  )
  return {
    loaded: data,
    error,
    // Hand SWR the fresh read: a bare mutate() can resolve to the cached rows.
    refresh: () => mutate(loadBalanceRows(accounts), { revalidate: false }),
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

/** Posts the changes, one request per portfolio carrying that portfolio's rows. */
export async function saveBalanceChanges(
  changes: BalanceChange[],
): Promise<void> {
  const byPortfolio = new Map<string, Record<string, unknown>[]>()
  for (const { row, adjustment, type } of changes) {
    const trns = byPortfolio.get(row.portfolio.id) ?? []
    trns.push(
      balanceAdjustmentTrn({
        assetId: row.account.id,
        trnType: type,
        amount: adjustment.amount,
        currency: row.currency,
        comments: `Set ${row.account.name} balance to ${row.currency} ${adjustment.newBalance.toFixed(2)}`,
      }),
    )
    byPortfolio.set(row.portfolio.id, trns)
  }
  for (const [portfolioId, data] of byPortfolio) {
    const response = await createTrns({ portfolioId, data })
    if (!response.ok) {
      throw new Error(
        (await readServerMessage(response)) ?? "Failed to set balance",
      )
    }
  }
}
