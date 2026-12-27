import type { SpendMonthSummary } from "types/independence"
import {
  useSpendLog,
  type SpendAccount,
} from "@components/features/wealth/useSpendLog"

export interface ExpenseSheetRow extends Omit<
  SpendMonthSummary,
  "debitedFrom"
> {
  /** The names of the bank accounts the month's spend left; absent when none. */
  debitedFrom?: string
}

/** Each account once: two portfolios can hold the same one. */
const accountNames = (
  { debitedAccounts, debitedFrom }: SpendMonthSummary,
  accounts: SpendAccount[],
): string | undefined => {
  const debited = debitedAccounts ?? (debitedFrom ? [debitedFrom] : [])
  const ids = new Set(debited.map((a) => a.cashAssetId))
  const names = [...ids].flatMap(
    (id) => accounts.find((a) => a.id === id)?.name ?? [],
  )
  return names.join(", ") || undefined
}

/**
 * svc-retire's recorded months in the spend log's window (the last 24
 * months and any saved ahead), newest first, naming the accounts each month's
 * spend left.
 */
export function useExpenseSheets(): {
  rows: ExpenseSheetRow[]
  currency: string
  isLoading: boolean
  /** The spend log failed to load. */
  unavailable: boolean
} {
  const log = useSpendLog()
  return {
    rows: log.sheets.map((sheet) => ({
      ...sheet,
      debitedFrom: accountNames(sheet, log.accounts),
    })),
    currency: log.currency ?? "",
    isLoading: log.isLoading,
    unavailable: log.spendUnavailable,
  }
}
