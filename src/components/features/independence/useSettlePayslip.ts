import { useState } from "react"
import { useSWRConfig } from "swr"
import type { Payslip } from "types/beancounter"
import { holdingKey, portfoliosKey } from "@utils/api/fetchHelper"
import {
  aggregatedHoldingsTodayKey,
  isNetWorthKey,
} from "@utils/api/client/holdings"
import {
  payslipsKey,
  SETTLE_PAYSLIP_FAILED,
  settlePayslip,
} from "@utils/api/client/payslips"
import { isProposedTrnsKey } from "@utils/api/client/trns"
import { toErrorMessage } from "@utils/formatters"

/** The payslip to settle, and the portfolio whose totals it then moves. */
export type PayslipToSettle = Pick<
  Payslip,
  "batch" | "payDate" | "portfolioCode"
>

/**
 * Accepts a payslip recorded for the owner. While `pending` there is nothing
 * to click; `error` is the server's reason when it refused, and the payslip
 * stays where it is. Once settled, everything the payslip moves is read
 * again: the payslips, the proposed counts and the totals.
 */
export function useSettlePayslip({
  batch,
  payDate,
  portfolioCode,
}: PayslipToSettle): {
  accept: () => Promise<void>
  pending: boolean
  error: string | null
} {
  const { mutate } = useSWRConfig()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const accept = async (): Promise<void> => {
    setPending(true)
    setError(null)
    const failure = await settlePayslip(batch, payDate).then(
      () => null,
      (e: unknown) => toErrorMessage(e, SETTLE_PAYSLIP_FAILED),
    )
    if (failure === null) {
      // Cash, CPF and every total built on them now count the payslip.
      void mutate(isProposedTrnsKey)
      void mutate(holdingKey(portfolioCode, "today"))
      void mutate(aggregatedHoldingsTodayKey)
      void mutate(portfoliosKey)
      void mutate(isNetWorthKey)
      // Waited for, so the button stays busy until the payslip has gone.
      await mutate(payslipsKey)
    }
    setError(failure)
    setPending(false)
  }

  return { accept, pending, error }
}
