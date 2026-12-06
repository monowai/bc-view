import React from "react"
import Tooltip from "@components/ui/Tooltip"
import { PayslipTemplateRequest } from "types/independence"
import MathInput from "@components/ui/MathInput"
import { formatCurrency } from "@utils/formatters"
import { useUserPreferences } from "@contexts/UserPreferencesContext"
import { showPortfolioPicker } from "@lib/user/zenMode"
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

const selectClass =
  "w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-independence-500 focus:ring-2 focus:ring-independence-500"

// A figure's column: every amount right-aligns on one edge (Tabular Numerals).
const figureClass = `${fieldClass} w-36 text-right`

/** A label with its explainer in a tooltip, kept out of the way until hovered. */
export function ExplainedLabel({
  hint,
  children,
}: {
  hint?: string
  children: React.ReactElement
}): React.ReactElement {
  return hint ? <Tooltip text={hint}>{children}</Tooltip> : children
}

/** One ledger line: the label on the left, its figure on the right. */
function LedgerRow({
  id,
  label,
  hint,
  children,
}: {
  id: string
  label: string
  hint?: string
  children: React.ReactNode
}): React.ReactElement {
  return (
    <div className="flex items-center justify-between gap-4">
      <ExplainedLabel hint={hint}>
        <label htmlFor={id} className="text-sm text-gray-700">
          {label}
        </label>
      </ExplainedLabel>
      {children}
    </div>
  )
}

/** A group's name, set above its fields. */
function GroupHeading({ children }: { children: string }): React.ReactElement {
  return (
    <h3 className="mb-3 text-sm font-semibold text-gray-900">{children}</h3>
  )
}

// A pay day is a day of the month; short months pay on their last day.
const FIRST_PAY_DAY = 1
const LAST_PAY_DAY = 31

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
 * cannot be saved. svc-retire refuses blank ids and a pay day outside 1 to 31,
 * so those are named first.
 */
export async function putPayslipTemplate(
  scenarioId: string,
  template: PayslipTemplateRequest,
): Promise<void> {
  if (
    !Number.isInteger(template.payDay) ||
    template.payDay < FIRST_PAY_DAY ||
    template.payDay > LAST_PAY_DAY
  ) {
    throw new Error(`Pay day must be ${FIRST_PAY_DAY} to ${LAST_PAY_DAY}`)
  }
  if (!(template.portfolioId && template.cashAssetId)) {
    throw new Error("Choose the portfolio and account the payslip is paid into")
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
  afterPayDay,
}: {
  template: PayslipTemplateRequest
  onChange: (patch: Partial<PayslipTemplateRequest>) => void
  /** Shown under the pay day, as Set Up Payslip's monthly repeat is. */
  afterPayDay?: React.ReactNode
}): React.ReactElement {
  const { portfolios, accountOptions, cashOptions } = usePayslipAccounts(true)
  const { preferences } = useUserPreferences()
  // Zen mode: one portfolio, nothing to choose; the payslip goes to it.
  const showPortfolio = showPortfolioPicker(portfolios, preferences)
  const net = template.grossSalary - template.tax
  return (
    <div className="grid grid-cols-1 gap-x-10 gap-y-6 sm:grid-cols-2">
      <section aria-label="Monthly Pay">
        <GroupHeading>Monthly Pay</GroupHeading>
        <div className="space-y-3">
          <LedgerRow
            id="scenario-payslip-day"
            label="Pay day"
            hint="Short months pay on their last day"
          >
            <input
              id="scenario-payslip-day"
              type="number"
              inputMode="numeric"
              min={FIRST_PAY_DAY}
              max={LAST_PAY_DAY}
              value={template.payDay}
              onChange={(e) => onChange({ payDay: Number(e.target.value) })}
              className={`${fieldClass} w-16 shrink-0 text-right [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
            />
          </LedgerRow>
          {afterPayDay}
          <LedgerRow
            id="scenario-payslip-gross"
            label="Salary"
            hint="What your employer pays you"
          >
            <MathInput
              id="scenario-payslip-gross"
              aria-label="Payslip gross"
              value={template.grossSalary}
              emptyAs={0}
              onChange={(grossSalary) => onChange({ grossSalary })}
              className={figureClass}
            />
          </LedgerRow>
          <LedgerRow
            id="scenario-payslip-tax"
            label="Tax taken off"
            hint="Leave blank if you pay your own tax"
          >
            <MathInput
              id="scenario-payslip-tax"
              aria-label="Payslip tax"
              value={template.tax}
              emptyAs={0}
              placeholder="0.00"
              onChange={(tax) => onChange({ tax })}
              className={figureClass}
            />
          </LedgerRow>
          <div className="flex items-baseline justify-between border-t border-gray-200 pt-3">
            <ExplainedLabel hint="Before CPF, KiwiSaver or other deductions, taken off when you enter each payslip">
              <span className="text-sm font-medium text-gray-900">
                After tax
              </span>
            </ExplainedLabel>
            <span
              data-testid="payslip-net"
              className="w-36 px-2 text-right font-mono text-sm font-semibold tabular-nums text-gray-900"
            >
              {formatCurrency(net)}
            </span>
          </div>
        </div>
      </section>
      <section aria-label="Where it goes">
        <GroupHeading>Where it goes</GroupHeading>
        <div className="space-y-3">
          {showPortfolio && (
            <div>
              <label
                htmlFor="scenario-payslip-portfolio"
                className="mb-1 block text-sm text-gray-700"
              >
                Portfolio
              </label>
              <PayslipPortfolioSelect
                id="scenario-payslip-portfolio"
                aria-label="Payslip portfolio"
                value={template.portfolioId}
                onChange={(portfolioId) => onChange({ portfolioId })}
                portfolios={portfolios}
                className={selectClass}
              />
            </div>
          )}
          <div>
            <label
              htmlFor="scenario-payslip-pay-into"
              className="mb-1 block text-sm text-gray-700"
            >
              Account
            </label>
            <PayslipPayIntoSelect
              id="scenario-payslip-pay-into"
              aria-label="Payslip pay into"
              value={template.cashAssetId}
              onChange={(cashAssetId) => onChange({ cashAssetId })}
              accountOptions={accountOptions}
              cashOptions={cashOptions}
              className={selectClass}
            />
          </div>
        </div>
      </section>
    </div>
  )
}
