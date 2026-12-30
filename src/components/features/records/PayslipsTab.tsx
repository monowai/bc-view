import React, { useState } from "react"
import { Payslip } from "types/beancounter"
import Alert from "@components/ui/Alert"
import EmptyState from "@components/ui/EmptyState"
import SavedWithWarnings from "@components/ui/SavedWithWarnings"
import Spinner from "@components/ui/Spinner"
import PayslipModal from "@components/features/independence/PayslipModal"
import CpfSourceNote from "@components/features/independence/CpfSourceNote"
import AcceptPayslipButton from "@components/features/independence/AcceptPayslipButton"
import { usePayslips } from "@components/features/independence/usePayslips"
import { useSettlePayslip } from "@components/features/independence/useSettlePayslip"
import { formatCurrency, formatDate } from "@lib/formatters"
import {
  EDIT_BUTTON,
  TD,
  TD_NUM,
  TH,
  TH_NUM,
  WAITING_PILL,
} from "@components/features/records/recordsTable"

/** The table's columns: a line under a row spans them all. */
const COLUMNS = 8

/**
 * One payslip. One recorded for the owner and not yet accepted says so, and
 * is accepted from its row; why it could not be takes a line under it.
 */
function PayslipRow({
  payslip: p,
  onEdit,
}: {
  payslip: Payslip
  onEdit: (payslip: Payslip) => void
}): React.ReactElement {
  const { accept, pending, error, warnings, dismissWarnings } =
    useSettlePayslip(p)
  const proposed = p.status === "PROPOSED"
  const date = formatDate(p.tradeDate)
  return (
    <>
      <tr>
        <td className={TD}>
          {date}
          {proposed && (
            <span className={`ml-2 ${WAITING_PILL}`}>
              {"Awaiting your acceptance"}
            </span>
          )}
        </td>
        <td className={TD}>{p.portfolioCode}</td>
        <td className={TD}>
          {p.cashAssetName}
          <span className="ml-1 text-xs text-gray-500">{p.currency}</span>
        </td>
        <td className={TD_NUM}>{formatCurrency(p.grossSalary)}</td>
        <td className={TD_NUM}>{formatCurrency(p.tax)}</td>
        <td className={TD_NUM}>
          <CpfSourceNote source={p.cpfSource} before />
          {formatCurrency(p.employeeContribution)}
        </td>
        <td className={`${TD_NUM} font-semibold`}>
          {formatCurrency(p.netPay)}
        </td>
        <td className={`${TD} space-x-2 text-right`}>
          {proposed && warnings.length === 0 && (
            <AcceptPayslipButton
              accept={accept}
              pending={pending}
              label="Accept"
              ariaLabel={`Accept payslip ${date}`}
              className={EDIT_BUTTON}
            />
          )}
          <button
            type="button"
            onClick={() => onEdit(p)}
            aria-label={`Edit payslip ${date}`}
            className={EDIT_BUTTON}
          >
            {"Edit"}
          </button>
        </td>
      </tr>
      {warnings.length > 0 && (
        <tr>
          <td colSpan={COLUMNS} className="px-4 pb-3">
            <SavedWithWarnings
              warnings={warnings}
              dismissLabel="Done"
              onDismiss={dismissWarnings}
            />
          </td>
        </tr>
      )}
      {error && (
        <tr>
          <td colSpan={COLUMNS} className="px-4 pb-3">
            <Alert>{error}</Alert>
          </td>
        </tr>
      )}
    </>
  )
}

/**
 * Every recorded payslip, newest first. Amounts are svc-data's, net pay
 * included; a payslip opens for amending, and a save re-posts its legs.
 */
export default function PayslipsTab(): React.ReactElement {
  const { payslips, isLoading, error } = usePayslips()
  const [editing, setEditing] = useState<Payslip | null>(null)
  const [recording, setRecording] = useState(false)

  const enterButton = (
    <button
      type="button"
      onClick={() => setRecording(true)}
      className={EDIT_BUTTON}
    >
      {"Enter Payslip"}
    </button>
  )

  const dialogs = (
    <>
      {editing && (
        <PayslipModal
          modalOpen
          payslip={editing}
          onClose={() => setEditing(null)}
        />
      )}
      <PayslipModal modalOpen={recording} onClose={() => setRecording(false)} />
    </>
  )

  if (error) {
    return <Alert>{"Could not load your payslips. Try again later."}</Alert>
  }
  if (isLoading) return <Spinner label="Loading…" />
  if (payslips.length === 0) {
    return (
      <>
        <EmptyState
          icon="fas fa-money-check-dollar"
          title="No payslips recorded"
          description="Record your pay: salary in, deductions out, and your pension contribution credited."
          action={enterButton}
        />
        {dialogs}
      </>
    )
  }

  return (
    <>
      <div className="mb-3 flex justify-end">{enterButton}</div>
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className={TH}>{"Pay date"}</th>
              <th className={TH}>{"Portfolio"}</th>
              <th className={TH}>{"Paid into"}</th>
              <th className={TH_NUM}>{"Gross"}</th>
              <th className={TH_NUM}>{"Tax"}</th>
              <th className={TH_NUM}>{"Your CPF"}</th>
              <th className={TH_NUM}>{"Net pay"}</th>
              <th className={TH}>
                <span className="sr-only">{"Actions"}</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 bg-white">
            {payslips.map((p) => (
              <PayslipRow
                key={`${p.batch}/${p.payDate}`}
                payslip={p}
                onEdit={setEditing}
              />
            ))}
          </tbody>
        </table>
      </div>
      {dialogs}
    </>
  )
}
