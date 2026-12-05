import React from "react"
import { PayslipTemplateRequest } from "types/independence"
import MathInput from "@components/ui/MathInput"
import {
  PayslipPayIntoSelect,
  PayslipPortfolioSelect,
  usePayslipAccounts,
} from "@components/features/independence/PayslipAccountSelects"
import { savePayslipTemplate } from "@utils/api/client/independence"
import { readServerMessage } from "@utils/api/client/request"

/** A ledger figure input, shared with the work plan editor. */
export const fieldClass =
  "rounded-md border border-gray-300 px-2 py-1.5 font-mono tabular-nums focus:border-independence-500 focus:ring-2 focus:ring-independence-500"

const payslipSelectClass = "w-48 rounded-md border border-gray-300 px-2 py-1.5"

/** One payslip line: the label on the left, its field on the right. */
function Row({
  id,
  label,
  children,
}: {
  id: string
  label: string
  children: React.ReactNode
}): React.ReactElement {
  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="text-sm text-gray-700">
        {label}
      </label>
      {children}
    </div>
  )
}

/** The template as PUT sends it: svc-retire resolves its pay date. */
const toTemplateRequest = ({
  payDay,
  grossSalary,
  tax,
  portfolioId,
  cashAssetId,
}: PayslipTemplateRequest): PayslipTemplateRequest => ({
  payDay,
  grossSalary,
  tax,
  portfolioId,
  cashAssetId,
})

/**
 * Store [template] on the work plan, throwing the message to show when it
 * cannot be saved. svc-retire refuses blank ids, so those are named first.
 */
export async function putPayslipTemplate(
  scenarioId: string,
  template: PayslipTemplateRequest,
): Promise<void> {
  if (!(template.portfolioId && template.cashAssetId)) {
    throw new Error("Choose the payslip's portfolio and pay-into account")
  }
  const res = await savePayslipTemplate(scenarioId, toTemplateRequest(template))
  if (!res.ok) {
    throw new Error(
      (await readServerMessage(res)) || "Failed to save the payslip",
    )
  }
}

/**
 * A work plan's payslip: what Enter Payslip starts from. Edited in the work
 * plan editor and in Plan → Set Up Payslip.
 */
export default function PayslipTemplateFields({
  template,
  onChange,
}: {
  template: PayslipTemplateRequest
  onChange: (patch: Partial<PayslipTemplateRequest>) => void
}): React.ReactElement {
  const { portfolios, accountOptions, cashOptions } = usePayslipAccounts(true)
  return (
    <div className="grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2">
      <Row id="scenario-payslip-day" label="Pay day">
        <input
          id="scenario-payslip-day"
          type="number"
          min={1}
          max={31}
          value={template.payDay}
          onChange={(e) => onChange({ payDay: Number(e.target.value) })}
          className={`${fieldClass} w-20 text-right`}
        />
      </Row>
      <Row id="scenario-payslip-gross" label="Gross">
        <MathInput
          id="scenario-payslip-gross"
          aria-label="Payslip gross"
          value={template.grossSalary}
          emptyAs={0}
          onChange={(grossSalary) => onChange({ grossSalary })}
          className={`${fieldClass} w-32 text-right`}
        />
      </Row>
      <Row id="scenario-payslip-tax" label="Tax deducted">
        <MathInput
          id="scenario-payslip-tax"
          aria-label="Payslip tax"
          value={template.tax}
          emptyAs={0}
          onChange={(tax) => onChange({ tax })}
          className={`${fieldClass} w-32 text-right`}
        />
      </Row>
      <Row id="scenario-payslip-portfolio" label="Portfolio">
        <PayslipPortfolioSelect
          id="scenario-payslip-portfolio"
          aria-label="Payslip portfolio"
          value={template.portfolioId}
          onChange={(portfolioId) => onChange({ portfolioId })}
          portfolios={portfolios}
          className={payslipSelectClass}
        />
      </Row>
      <Row id="scenario-payslip-pay-into" label="Pay into">
        <PayslipPayIntoSelect
          id="scenario-payslip-pay-into"
          aria-label="Payslip pay into"
          value={template.cashAssetId}
          onChange={(cashAssetId) => onChange({ cashAssetId })}
          accountOptions={accountOptions}
          cashOptions={cashOptions}
          className={payslipSelectClass}
        />
      </Row>
    </div>
  )
}
