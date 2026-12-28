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
 * again: the payslips, the proposed counts and the totals. When the server
 * said something about the cash, that waits until `dismissWarnings`, as the
 * payslip may leave its list with it.
 */
export function useSettlePayslip({
  batch,
  payDate,
  portfolioCode,
}: PayslipToSettle): {
  accept: () => Promise<void>
  pending: boolean
  error: string | null
  warnings: string[]
  dismissWarnings: () => void
} {
  const { mutate } = useSWRConfig()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [warnings, setWarnings] = useState<string[]>([])

  const readAgain = async (): Promise<void> => {
    // Its legs are no longer proposed, whichever count or list held them.
    void mutate(isProposedTrnsKey)
    // Waited for, so the button stays busy until the payslip has gone.
    await refreshPayslipTotals([portfolioCode], mutate)
  }

  const accept = async (): Promise<void> => {
    setPending(true)
    setError(null)
    try {
      const said = (await settlePayslip(batch, payDate)).warnings ?? []
      setWarnings(said)
      if (said.length === 0) await readAgain()
    } catch (e) {
      setError(toErrorMessage(e, SETTLE_PAYSLIP_FAILED))
    }
    setPending(false)
  }

  const dismissWarnings = (): void => {
    setWarnings([])
    void readAgain()
  }

  return { accept, pending, error, warnings, dismissWarnings }
}
