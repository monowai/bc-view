import { mutate as globalMutate, type ScopedMutator } from "swr"
import { holdingKey, portfoliosKey } from "@utils/api/fetchHelper"
import { aggregatedHoldingsTodayKey } from "@utils/api/client/holdings"
import { payslipsKey } from "@utils/api/client/payslips"
import { refreshNetWorth } from "@lib/wealth/refreshNetWorth"

/**
 * Refetch what a payslip moves: cash, CPF and every total built on them, in
 * each portfolio named by its code, and the payslips themselves. Call it once
 * a payslip is saved, deleted or settled. Resolves when the payslips have
 * been read again. `mutate` is the cache to refresh, the global one unless a
 * caller sits under a cache of its own.
 */
export function refreshPayslipTotals(
  portfolioCodes: string[],
  mutate: ScopedMutator = globalMutate,
): Promise<unknown> {
  portfolioCodes.forEach((code) => void mutate(holdingKey(code, "today")))
  void mutate(aggregatedHoldingsTodayKey)
  void refreshNetWorth(mutate)
  // The wealth screen sums portfolio.marketValue from this list; without
  // refreshing it the top-line total stays stale after a payslip posts.
  void mutate(portfoliosKey)
  return mutate(payslipsKey)
}
