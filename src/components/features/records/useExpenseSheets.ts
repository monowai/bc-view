import { useSpendLog } from "@components/features/wealth/useSpendLog"
import { SpendSheet, spendSheets } from "@lib/independence/spendSummary"

export interface ExpenseSheetRow extends SpendSheet {
  /** The bank account the month's withdrawal debited; absent when none. */
  debitedFrom?: string
}

/**
 * The months with recorded spend in the spend log's window (the last 24
 * months), newest first, with the account each month's withdrawal debited.
 */
export function useExpenseSheets(): {
  rows: ExpenseSheetRow[]
  currency: string
  isLoading: boolean
  /** The spend log failed to load. */
  unavailable: boolean
} {
  const log = useSpendLog()
  const accountName = (month: string): string | undefined => {
    const debit = log.debits.find((d) => d.month === month)
    return log.accounts.find((a) => a.id === debit?.cashAssetId)?.name
  }
  return {
    rows: spendSheets(log.entries, log.budgets, log.historyMonths).map(
      (sheet) => ({ ...sheet, debitedFrom: accountName(sheet.month) }),
    ),
    currency: log.currency ?? "",
    isLoading: log.isLoading,
    unavailable: log.spendUnavailable,
  }
}
