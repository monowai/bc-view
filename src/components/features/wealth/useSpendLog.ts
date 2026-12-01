import useSwr from "swr"
import type { SpendDebit, SpendEntry } from "types/independence"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { accountsKey } from "@utils/api/client/assets"
import { getAssetCurrency, toAssetArray } from "@lib/assets/assetUtils"
import { useUserPreferences } from "@contexts/UserPreferencesContext"
import { usePrimaryPlan } from "@components/features/independence/usePrimaryPlan"
import { usePlanExpenses } from "@components/features/independence/usePlanExpenses"
import { useSpendHistory } from "@components/features/wealth/useSpendHistory"
import { retirementBudgets } from "@lib/independence/spendSummary"

/** A private bank account the month's spend can be debited from. */
export interface SpendAccount {
  id: string
  name: string
}

interface SpendLog {
  /** The primary plan's monthly budget by category; empty without a plan. */
  budgets: Record<string, number>
  entries: SpendEntry[]
  /** The bank withdrawals already posted, one per debited month. */
  debits: SpendDebit[]
  /** Private bank accounts in the spend currency: the only ones it may debit. */
  accounts: SpendAccount[]
  /** The currency spend is recorded in; null only with no currency anywhere. */
  currency: string | null
  /** The primary plan's expenses currency, or null without a plan. */
  planCurrency: string | null
  /** `YYYY-MM`, oldest first. */
  historyMonths: string[]
  isLoading: boolean
  /** The spend log failed to load; nothing may be saved over it. */
  spendUnavailable: boolean
  refresh: () => void
}

/**
 * The spend log's history, without a plan to start from: the recorded
 * entries, the withdrawals, the accounts to debit, and the primary plan's
 * budget to chart against. A month's entry form is svc-retire's sheet, not
 * this. The currency is the log's own once anything is recorded (svc-retire
 * locks it), else the plan's, else the user's reporting currency.
 */
export function useSpendLog(): SpendLog {
  const history = useSpendHistory()
  const { primaryPlan, resolved } = usePrimaryPlan()
  const { expenses, isLoading: expensesLoading } = usePlanExpenses(
    primaryPlan?.id,
  )
  const { preferences } = useUserPreferences()
  const { data: accountData, isLoading: accountsLoading } = useSwr<{
    data: unknown
  }>(accountsKey, simpleFetcher(accountsKey))

  const planCurrency = primaryPlan?.expensesCurrency ?? null

  const currency =
    history.entries[0]?.currency ??
    planCurrency ??
    preferences?.reportingCurrencyCode ??
    preferences?.baseCurrencyCode ??
    null
  // No FX: the withdrawal must equal the recorded total.
  const accounts = toAssetArray(accountData?.data)
    .filter((a) => getAssetCurrency(a) === currency)
    .map((a) => ({ id: a.id, name: a.name || a.code }))

  return {
    budgets: retirementBudgets(expenses),
    entries: history.entries,
    debits: history.debits,
    accounts,
    currency,
    planCurrency,
    historyMonths: history.historyMonths,
    isLoading:
      history.isLoading ||
      // The month's account is chosen once, at open, from this list.
      Boolean(accountsLoading) ||
      !resolved ||
      (primaryPlan !== undefined && expensesLoading),
    spendUnavailable: history.error !== undefined,
    refresh: history.refresh,
  }
}
