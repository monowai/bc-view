import { useState } from "react"
import { useSWRConfig } from "swr"
import type { Payslip } from "types/beancounter"
import {
  SETTLE_PAYSLIP_FAILED,
  settlePayslip,
} from "@utils/api/client/payslips"
import { isProposedTrnsKey } from "@utils/api/client/trns"
import { toErrorMessage } from "@utils/formatters"
import { refreshPayslipTotals } from "@lib/wealth/refreshPayslipTotals"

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
      // Its legs are no longer proposed, whichever count or list held them.
      void mutate(isProposedTrnsKey)
      // Waited for, so the button stays busy until the payslip has gone.
      await refreshPayslipTotals([portfolioCode], mutate)
    }
    setError(failure)
    setPending(false)
  }

  return { accept, pending, error }
}
