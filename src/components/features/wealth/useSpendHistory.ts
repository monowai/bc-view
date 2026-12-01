import { useState } from "react"
import useSwr from "swr"
import type { SpendEntry, SpendResponse } from "types/independence"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { spendKey } from "@utils/api/client/independence"
import { trailingMonths } from "@lib/independence/spendSummary"

/** Months of spend history loaded; the dashboard summary uses the last 12. */
const HISTORY_MONTHS = 24

/** The user's spend log over the last two years, for the dashboard summary. */
export function useSpendHistory(): {
  /** `YYYY-MM`, oldest first. */
  historyMonths: string[]
  entries: SpendEntry[]
  isLoading: boolean
  error: unknown
} {
  // Fixed at mount: the window must not shift between renders.
  const [historyMonths] = useState(() =>
    trailingMonths(new Date(), HISTORY_MONTHS),
  )
  const url = spendKey(
    historyMonths[0],
    historyMonths[historyMonths.length - 1],
  )
  const { data, error, isLoading } = useSwr<SpendResponse>(
    url,
    simpleFetcher(url),
  )
  return {
    historyMonths,
    entries: data?.data ?? [],
    isLoading: Boolean(isLoading),
    error,
  }
}
