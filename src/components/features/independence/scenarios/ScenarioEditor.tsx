import React, { useState, useCallback, useRef } from "react"
import {
  PayslipTemplate,
  PayslipTemplateRequest,
  WorkScenario,
  WorkScenarioRequest,
  WorkScenarioResponse,
} from "types/independence"
import Dialog from "@components/ui/Dialog"
import MathInput from "@components/ui/MathInput"
import {
  PayslipPayIntoSelect,
  PayslipPortfolioSelect,
  usePayslipAccounts,
} from "@components/features/independence/PayslipAccountSelects"
import { mutate } from "swr"
import ScenarioContributions from "@components/features/independence/scenarios/ScenarioContributions"
import ScenarioExpenses from "@components/features/independence/scenarios/ScenarioExpenses"
import {
  savePayslipTemplate,
  workScenarioKey,
  workScenariosKey,
} from "@utils/api/client/independence"
import { readServerMessage } from "@utils/api/client/request"
import { useIndependenceSettings } from "@components/features/independence/useIndependenceSettings"
import { currentAgeFromSettings } from "@lib/independence/age"
import { grossIncomeHint } from "@utils/independence/messages"

interface ScenarioEditorProps {
  scenario?: WorkScenario | null
  /** Currency to default a NEW scenario to — typically the plan currency. */
  defaultCurrency?: string
  onSave: (data: WorkScenarioRequest) => Promise<void>
  onClose: () => void
}

// Same set (and order) as the onboarding / asset currency pickers.
const CURRENCIES = ["NZD", "USD", "AUD", "GBP", "EUR", "SGD", "CAD", "JPY"]

const FALLBACK_CURRENCY = "SGD"

type EditorTab = "details" | "expenses" | "pensions"

const TABS: { id: EditorTab; label: string }[] = [
  { id: "details", label: "Details" },
  { id: "expenses", label: "Expenses" },
  { id: "pensions", label: "Pensions" },
]

const fieldClass =
  "rounded-md border border-gray-300 px-2 py-1.5 font-mono tabular-nums focus:border-independence-500 focus:ring-2 focus:ring-independence-500"

/** One ledger line: the label on the left, its figure right-aligned. */
function MoneyRow({
  id,
  label,
  value,
  onChange,
  readOnly = false,
  note,
}: {
  id: string
  label: string
  value: number | undefined
  onChange: (value: number) => void
  readOnly?: boolean
  note?: React.ReactNode
}): React.ReactElement {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm text-gray-700">
          {label}
        </label>
        {note && <div className="text-xs text-gray-500">{note}</div>}
      </div>
      <input
        id={id}
        type="number"
        min={0}
        readOnly={readOnly}
        value={value ?? 0}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
        className={`${fieldClass} w-32 text-right ${
          readOnly ? "bg-gray-50 text-gray-600" : ""
        }`}
      />
    </div>
  )
}

// Seed the editor form: hydrate from an existing scenario, otherwise start
// blank with the supplied plan/default currency.
function seedForm(
  scenario: WorkScenario | null | undefined,
  defaultCurrency: string | undefined,
): WorkScenarioRequest {
  if (scenario) {
    return {
      name: scenario.name,
      workingIncomeMonthly: scenario.workingIncomeMonthly,
      workingExpensesMonthly: scenario.workingExpensesMonthly,
      taxesMonthly: scenario.taxesMonthly,
      bonusMonthly: scenario.bonusMonthly,
      // API stores allocation as a decimal fraction (0.5 = 50%); the form edits
      // a 0–100 percent, so scale up on read and back down on save.
      investmentAllocationPercent: scenario.investmentAllocationPercent * 100,
      currency: scenario.currency,
    }
  }
  return {
    name: "",
    workingIncomeMonthly: 0,
    workingExpensesMonthly: 0,
    taxesMonthly: 0,
    bonusMonthly: 0,
    investmentAllocationPercent: 80,
    currency: defaultCurrency || FALLBACK_CURRENCY,
  }
}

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
 * The work plan's payslip: what Enter Payslip starts from. Saving a payslip
 * sets it; here it can be corrected.
 */
function PayslipFields({
  template,
  onChange,
}: {
  template: PayslipTemplate | null
  onChange: (patch: Partial<PayslipTemplateRequest>) => void
}): React.ReactElement {
  const { portfolios, accountOptions, cashOptions } = usePayslipAccounts(
    template !== null,
  )
  return (
    <fieldset className="space-y-2 border-t border-gray-200 pt-3">
      <legend className="mb-2 text-sm font-semibold text-gray-900">
        Payslip
      </legend>
      {template ? (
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
          <Row id="scenario-payslip-tax" label="Tax">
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
      ) : (
        <p className="text-xs text-gray-500">
          Saving a payslip sets it, and Enter Payslip then starts from it.
        </p>
      )}
    </fieldset>
  )
}

function computeContribution(form: WorkScenarioRequest): number {
  const income = (form.workingIncomeMonthly || 0) + (form.bonusMonthly || 0)
  const outgoings =
    (form.workingExpensesMonthly || 0) + (form.taxesMonthly || 0)
  const surplus = income - outgoings
  const pct = (form.investmentAllocationPercent || 0) / 100
  return Math.round(surplus * pct)
}

export default function ScenarioEditor({
  scenario,
  defaultCurrency,
  onSave,
  onClose,
}: ScenarioEditorProps): React.ReactElement {
  const isEditing = !!scenario
  // Lazy-init so the very first render of an Edit hydrates from the scenario;
  // a plain DEFAULT seed left the form at zeros because the prevScenario guard
  // below only fires when the prop *changes* after mount.
  const [form, setForm] = useState<WorkScenarioRequest>(() =>
    seedForm(scenario, defaultCurrency),
  )
  // Edits to the payslip template; null until one is made. The template is
  // PUT only when edited, so saving the work plan never overwrites one a
  // payslip stored meanwhile.
  const [payslipEdit, setPayslipEdit] =
    useState<Partial<PayslipTemplateRequest> | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  // With categories, Monthly Expenses is their total, kept by svc-retire.
  const [categorised, setCategorised] = useState(false)
  const [tab, setTabState] = useState<EditorTab>("details")
  const tablistRef = useRef<HTMLDivElement>(null)
  // A tab opens at its top, not at the last tab's scroll position.
  const setTab = useCallback((next: EditorTab) => {
    setTabState(next)
    tablistRef.current?.scrollIntoView?.({ block: "nearest" })
  }, [])
  const [error, setError] = useState<string | null>(null)
  // yearOfBirth lives in user-level Independence settings (svc-retire) now,
  // not on the plan — the prior fetch of /api/independence/plans[0].yearOfBirth
  // was always undefined post-migration and the salary tooltip never fired.
  const { settings: independenceSettings } = useIndependenceSettings()
  const currentAge = currentAgeFromSettings(independenceSettings)

  // Reseed if the scenario prop changes while mounted. Render-phase
  // "store previous value" pattern keyed on scenario.
  const [prevScenario, setPrevScenario] = useState(scenario)
  if (scenario !== prevScenario) {
    setPrevScenario(scenario)
    setForm(seedForm(scenario, defaultCurrency))
    setPayslipEdit(null)
  }

  const storedPayslip = scenario?.payslipTemplate ?? null
  const payslip = storedPayslip && { ...storedPayslip, ...payslipEdit }
  const changePayslip = useCallback(
    (patch: Partial<PayslipTemplateRequest>) =>
      setPayslipEdit((prev) => ({ ...prev, ...patch })),
    [],
  )

  const handleChange = useCallback(
    (field: keyof WorkScenarioRequest, value: string | number) => {
      setForm((prev) => ({ ...prev, [field]: value }))
    },
    [],
  )

  const scenarioId = scenario?.id
  const refreshTotal = useCallback(async (): Promise<void> => {
    if (!scenarioId) return
    try {
      const res = await fetch(workScenarioKey(scenarioId))
      if (!res.ok) throw new Error(`status ${res.status}`)
      const body: WorkScenarioResponse = await res.json()
      setForm((prev) => ({
        ...prev,
        workingExpensesMonthly: body.data.scenario.workingExpensesMonthly,
      }))
      mutate(workScenariosKey)
    } catch {
      setError("Monthly Expenses could not be refreshed. Reopen the scenario.")
    }
  }, [scenarioId])

  const handleSubmit = async (): Promise<void> => {
    if (!form.name.trim()) {
      setError("Name is required")
      return
    }
    // svc-retire stores blank ids, and Enter Payslip would then skip them.
    if (payslipEdit && !(payslip?.portfolioId && payslip.cashAssetId)) {
      setError("Choose the payslip's portfolio and pay-into account")
      return
    }
    setIsSubmitting(true)
    setError(null)
    try {
      // The template has its own endpoint; save it first so the work plan
      // list the parent refreshes after onSave carries it.
      if (scenario && payslip && payslipEdit) {
        const res = await savePayslipTemplate(
          scenario.id,
          toTemplateRequest(payslip),
        )
        if (!res.ok)
          throw new Error(
            (await readServerMessage(res)) || "Failed to save the payslip",
          )
      }
      await onSave({
        ...form,
        // Convert the 0–100 percent back to the decimal fraction the API stores.
        investmentAllocationPercent:
          (form.investmentAllocationPercent ?? 80) / 100,
      })
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to save scenario"
      setError(message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const contribution = computeContribution(form)

  const toExpenses = (label: string): React.ReactElement => (
    <button
      type="button"
      onClick={() => setTab("expenses")}
      className="text-independence-700 underline underline-offset-2 hover:text-independence-800"
    >
      {label}
    </button>
  )
  const expensesNote = ((): React.ReactNode => {
    if (categorised) return <>From categories · {toExpenses("Edit")}</>
    if (isEditing) return toExpenses("Set by category")
    return "Save first to set it by category"
  })()

  return (
    <Dialog
      title={isEditing ? "Edit Scenario" : "Create Scenario"}
      onClose={onClose}
      maxWidth="3xl"
      scrollable
      footer={
        <>
          <Dialog.CancelButton onClick={onClose} />
          <Dialog.SubmitButton
            onClick={handleSubmit}
            label={isEditing ? "Save" : "Create"}
            loadingLabel="Saving..."
            isSubmitting={isSubmitting}
            disabled={!form.name.trim()}
            variant="blue"
          />
        </>
      }
    >
      <Dialog.ErrorAlert message={error} />

      <div
        ref={tablistRef}
        role="tablist"
        aria-label="Scenario sections"
        className="flex gap-6 border-b border-gray-200"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`scenario-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`scenario-panel-${t.id}`}
            disabled={!isEditing && t.id !== "details"}
            title={
              !isEditing && t.id !== "details"
                ? "Create the scenario first"
                : undefined
            }
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-1 pb-2 text-sm disabled:cursor-not-allowed disabled:text-gray-300 ${
              tab === t.id
                ? "border-independence-500 font-medium text-gray-900"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div
        id="scenario-panel-details"
        role="tabpanel"
        aria-labelledby="scenario-tab-details"
        hidden={tab !== "details"}
        className="space-y-4"
      >
        <div className="flex items-center gap-3">
          <label
            htmlFor="scenario-name"
            className="text-sm font-medium text-gray-700"
          >
            Name
          </label>
          <input
            id="scenario-name"
            type="text"
            value={form.name}
            onChange={(e) => handleChange("name", e.target.value)}
            className="min-w-0 flex-1 rounded-md border border-gray-300 px-3 py-1.5 focus:border-independence-500 focus:ring-2 focus:ring-independence-500"
            placeholder="e.g. My Job"
            autoFocus
          />
          <label
            htmlFor="scenario-currency"
            className="text-sm font-medium text-gray-700"
          >
            Currency
          </label>
          <select
            id="scenario-currency"
            value={form.currency ?? FALLBACK_CURRENCY}
            onChange={(e) => handleChange("currency", e.target.value)}
            className="w-24 rounded-md border border-gray-300 px-2 py-1.5 focus:border-independence-500 focus:ring-2 focus:ring-independence-500"
          >
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-semibold text-gray-900">
              Coming in each month
            </legend>
            <MoneyRow
              id="scenario-income"
              label="Gross Monthly Income"
              value={form.workingIncomeMonthly}
              onChange={(v) => handleChange("workingIncomeMonthly", v)}
            />
            <MoneyRow
              id="scenario-bonus"
              label="Monthly Bonus (avg)"
              value={form.bonusMonthly}
              onChange={(v) => handleChange("bonusMonthly", v)}
            />
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-semibold text-gray-900">
              Going out each month
            </legend>
            <MoneyRow
              id="scenario-taxes"
              label="Monthly Taxes"
              value={form.taxesMonthly}
              onChange={(v) => handleChange("taxesMonthly", v)}
            />
            <MoneyRow
              id="scenario-expenses"
              label="Monthly Expenses"
              value={form.workingExpensesMonthly}
              onChange={(v) => handleChange("workingExpensesMonthly", v)}
              readOnly={categorised}
              note={expensesNote}
            />
          </fieldset>
        </div>
        <p className="text-xs text-gray-500">{grossIncomeHint}</p>

        <div className="flex items-end justify-between gap-4 border-t border-gray-200 pt-3">
          <div>
            <div className="flex items-center gap-3">
              <label
                htmlFor="scenario-allocation"
                className="text-sm text-gray-700"
              >
                Invested %
              </label>
              <input
                id="scenario-allocation"
                type="number"
                min={0}
                max={100}
                value={form.investmentAllocationPercent ?? 80}
                onChange={(e) =>
                  handleChange(
                    "investmentAllocationPercent",
                    parseFloat(e.target.value) || 0,
                  )
                }
                className={`${fieldClass} w-20`}
              />
            </div>
            <p className="mt-1 text-xs text-gray-500">
              (Income + Bonus − Taxes − Expenses) ×{" "}
              {form.investmentAllocationPercent ?? 80}% of the surplus
            </p>
          </div>
          <div className="text-right">
            <div className="text-sm text-gray-600">Monthly contribution</div>
            <div
              className={`font-mono text-lg font-semibold tabular-nums ${
                contribution < 0 ? "text-red-600" : "text-gray-900"
              }`}
            >
              {contribution < 0 ? "−" : ""}
              {form.currency || FALLBACK_CURRENCY}{" "}
              {Math.abs(contribution).toLocaleString()}
              {contribution < 0 && (
                <span className="ml-1 font-sans text-xs font-normal">
                  deficit
                </span>
              )}
            </div>
          </div>
        </div>

        <PayslipFields template={payslip} onChange={changePayslip} />
      </div>

      {isEditing && scenario && (
        <>
          <div
            id="scenario-panel-expenses"
            role="tabpanel"
            aria-labelledby="scenario-tab-expenses"
            hidden={tab !== "expenses"}
            className="space-y-3"
          >
            <ScenarioExpenses
              scenarioId={scenario.id}
              currency={form.currency || FALLBACK_CURRENCY}
              onCategorisedChange={setCategorised}
              onChanged={refreshTotal}
              total={form.workingExpensesMonthly ?? 0}
            />
          </div>

          {tab === "pensions" && (
            <div
              id="scenario-panel-pensions"
              role="tabpanel"
              aria-labelledby="scenario-tab-pensions"
            >
              <ScenarioContributions
                scenarioId={scenario.id}
                currency={form.currency || FALLBACK_CURRENCY}
                monthlySalary={form.workingIncomeMonthly}
                currentAge={currentAge}
              />
            </div>
          )}
        </>
      )}
    </Dialog>
  )
}
