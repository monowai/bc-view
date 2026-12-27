import { useState } from "react"
import useSwr from "swr"
import type { SpendMonthSummary, SpendSheetsResponse } from "types/independence"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { accountsKey } from "@utils/api/client/assets"
import { spendSheetsKey } from "@utils/api/client/independence"
import {
  getAssetCurrency,
  getDisplayCode,
  nameWithCode,
  toAssetArray,
} from "@lib/assets/assetUtils"
import { monthsThrough, trailingMonths } from "@lib/independence/spendSummary"

/** Months of spend the log shows. */
const HISTORY_MONTHS = 24

/** A private bank account the month's spend can be debited from. */
export interface SpendAccount {
  id: string
  name: string
  currency: string
}

interface SpendSheets {
  /** svc-retire's recorded months in the window, newest first. */
  sheets: SpendMonthSummary[]
  /** The log's currency, as svc-retire resolves it; null with none anywhere. */
  currency: string | null
  /** `YYYY-MM`, oldest first: the last two years, then any month saved ahead. */
  historyMonths: string[]
  isLoading: boolean
  /** The spend log failed to load; nothing may be saved over it. */
  spendUnavailable: boolean
}

interface SpendLog extends SpendSheets {
  /** Private bank accounts, each with its currency: a month debits only its own. */
  accounts: SpendAccount[]
}

/**
 * The spend log from two years back, months saved ahead included, as
 * svc-retire totals it. For a reader of the months alone: it asks for no
 * accounts and waits on none.
 */
export function useSpendSheets(): SpendSheets {
  // Fixed at mount: the window must not shift between renders.
  const [trailing] = useState(() => trailingMonths(new Date(), HISTORY_MONTHS))
  // No upper bound: svc-retire lists a month saved ahead, never one only viewed.
  const url = spendSheetsKey(trailing[0])
  const { data, error, isLoading } = useSwr<SpendSheetsResponse>(
    url,
    simpleFetcher(url),
  )
  // Newest first, so the first is the latest month recorded.
  const historyMonths = monthsThrough(trailing, data?.data[0]?.month)
  return {
    sheets: data?.data ?? [],
    currency: data?.currency ?? null,
    historyMonths,
    isLoading: Boolean(isLoading),
    // A failed refresh keeps the log already loaded.
    spendUnavailable: error !== undefined && data === undefined,
  }
}

/**
 * The spend log of {@link useSpendSheets}, and the bank accounts it may debit.
 * A month's form, with its categories and budget, is the month's own sheet:
 * see SpendDialog.
 */
export function useSpendLog(): SpendLog {
  const log = useSpendSheets()
  const { data: accountData, isLoading: accountsLoading } = useSwr<{
    data: unknown
  }>(accountsKey, simpleFetcher(accountsKey))

  // All of them: the account step offers those in the month's currency and
  // says when none is, and a debit's account is named whatever its currency.
  const accounts = toAssetArray(accountData?.data).map((a) => ({
    id: a.id,
    name: nameWithCode(a.name, getDisplayCode(a) || a.code),
    currency: getAssetCurrency(a),
  }))

  return {
    ...log,
    accounts,
    // The remembered account is chosen once, at open, from this list.
    isLoading: log.isLoading || Boolean(accountsLoading),
  }
}
