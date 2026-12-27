import React from "react"
import Dialog from "@components/ui/Dialog"
import Spinner from "@components/ui/Spinner"
import PayslipModal, {
  type BankPaid,
} from "@components/features/independence/PayslipModal"
import { usePayslip } from "@components/features/independence/usePayslips"

const loadFailure = (error: unknown): string =>
  (error as { message?: string } | undefined)?.message ||
  "Could not load the payslip. Try again later."

/**
 * Opens a recorded payslip for amending, loading it by its batch and pay
 * date: the way in from one of its transaction legs.
 */
export default function PayslipEditor({
  batch,
  payDate,
  bankPaid,
  onClose,
}: {
  batch: string
  payDate: string
  bankPaid?: BankPaid
  onClose: () => void
}): React.ReactElement {
  const { payslip, isLoading, error } = usePayslip(batch, payDate)
  if (error) {
    return (
      <Dialog title="Edit Payslip" onClose={onClose}>
        <p className="text-sm text-loss">{loadFailure(error)}</p>
      </Dialog>
    )
  }
  if (isLoading) {
    return (
      <Dialog title="Edit Payslip" onClose={onClose}>
        <Spinner label="Loading…" />
      </Dialog>
    )
  }
  if (!payslip) {
    return (
      <Dialog title="Edit Payslip" onClose={onClose}>
        <p className="text-sm text-loss">{"This payslip was not found."}</p>
      </Dialog>
    )
  }
  return (
    <PayslipModal
      modalOpen
      payslip={payslip}
      bankPaid={bankPaid}
      onClose={onClose}
    />
  )
}
