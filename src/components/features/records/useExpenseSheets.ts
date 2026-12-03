import type { SpendMonthSummary } from "types/independence"
import { useSpendLog } from "@components/features/wealth/useSpendLog"

export interface ExpenseSheetRow extends Omit<
  SpendMonthSummary,
  "debitedFrom"
> {
  /** The name of the bank account the month's withdrawal debited; absent when none. */
  debitedFrom?: string
}

/**
 * svc-retire's recorded months in the spend log's window (the last 24
 * months and any saved ahead), newest first, naming the account each month's
 * withdrawal debited.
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
      debitedFrom: log.accounts.find(
        (a) => a.id === sheet.debitedFrom?.cashAssetId,
      )?.name,
    })),
    currency: log.currency ?? "",
    isLoading: log.isLoading,
    unavailable: log.spendUnavailable,
  }
}
