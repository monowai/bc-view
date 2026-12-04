import React, { useState, useCallback, useRef } from "react"
import {
  WorkScenario,
  WorkScenarioRequest,
  WorkScenarioResponse,
} from "types/independence"
import Dialog from "@components/ui/Dialog"
import { mutate } from "swr"
import ScenarioContributions from "@components/features/independence/scenarios/ScenarioContributions"
import ScenarioExpenses from "@components/features/independence/scenarios/ScenarioExpenses"
import {
  workScenarioKey,
  workScenariosKey,
} from "@utils/api/client/independence"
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
  "w-full border border-gray-300 rounded-md px-3 py-2 font-mono tabular-nums focus:ring-2 focus:ring-independence-500 focus:border-independence-500"

const labelClass = "block text-sm font-medium text-gray-700 mb-1"

function MoneyField({
  id,
  label,
  value,
  onChange,
  hint,
}: {
  id: string
  label: string
  value: number | undefined
  onChange: (value: number) => void
  hint?: React.ReactNode
}): React.ReactElement {
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        id={id}
        type="number"
        min={0}
        value={value ?? 0}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
        className={fieldClass}
      />
      {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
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
  }

  const handleChange = useCallback(
    (field: keyof WorkScenarioRequest, value: string | number) => {
      setForm((prev) => ({ ...prev, [field]: value }))
    },
    [],
  )

  const scenarioId = scenario?.id
  const refreshTotal = useCallback(async (): Promise<void> => {
    if (!scenarioId) return
    const res = await fetch(workScenarioKey(scenarioId))
    if (!res.ok) return
    const body: WorkScenarioResponse = await res.json()
    setForm((prev) => ({
      ...prev,
      workingExpensesMonthly: body.data.scenario.workingExpensesMonthly,
    }))
    mutate(workScenariosKey)
  }, [scenarioId])

  const handleSubmit = async (): Promise<void> => {
    if (!form.name.trim()) {
      setError("Name is required")
      return
    }
    setIsSubmitting(true)
    setError(null)
    try {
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

  return (
    <Dialog
      title={isEditing ? "Edit Scenario" : "Create Scenario"}
      onClose={onClose}
      maxWidth="lg"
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
        className="space-y-5"
      >
        <div className="grid grid-cols-[1fr_8rem] gap-4">
          <div>
            <label htmlFor="scenario-name" className={labelClass}>
              Scenario Name
            </label>
            <input
              id="scenario-name"
              type="text"
              value={form.name}
              onChange={(e) => handleChange("name", e.target.value)}
              className="w-full border border-gray-300 rounded-md px-3 py-2 focus:ring-2 focus:ring-independence-500 focus:border-independence-500"
              placeholder="e.g. My Job"
              autoFocus
            />
          </div>
          <div>
            <label htmlFor="scenario-currency" className={labelClass}>
              Currency
            </label>
            <select
              id="scenario-currency"
              value={form.currency ?? FALLBACK_CURRENCY}
              onChange={(e) => handleChange("currency", e.target.value)}
              className="w-full border border-gray-300 rounded-md px-3 py-2 focus:ring-2 focus:ring-independence-500 focus:border-independence-500"
            >
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </div>
        </div>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-gray-900 mb-2">
            Coming in each month
          </legend>
          <div className="grid grid-cols-2 gap-4">
            <MoneyField
              id="scenario-income"
              label="Gross Monthly Income"
              value={form.workingIncomeMonthly}
              onChange={(v) => handleChange("workingIncomeMonthly", v)}
            />
            <MoneyField
              id="scenario-bonus"
              label="Monthly Bonus (avg)"
              value={form.bonusMonthly}
              onChange={(v) => handleChange("bonusMonthly", v)}
            />
          </div>
          <p className="text-xs text-gray-500">{grossIncomeHint}</p>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-gray-900 mb-2">
            Going out each month
          </legend>
          <div className="grid grid-cols-2 gap-4">
            <MoneyField
              id="scenario-taxes"
              label="Monthly Taxes"
              value={form.taxesMonthly}
              onChange={(v) => handleChange("taxesMonthly", v)}
            />
            <div>
              <label htmlFor="scenario-expenses" className={labelClass}>
                Monthly Expenses
              </label>
              <input
                id="scenario-expenses"
                type="number"
                min={0}
                readOnly={categorised}
                value={form.workingExpensesMonthly ?? 0}
                onChange={(e) =>
                  handleChange(
                    "workingExpensesMonthly",
                    parseFloat(e.target.value) || 0,
                  )
                }
                className={`${fieldClass} ${
                  categorised ? "bg-gray-50 text-gray-600" : ""
                }`}
              />
              <p className="mt-1 text-xs text-gray-500">
                {categorised ? (
                  <>
                    Total of your categories ·{" "}
                    <button
                      type="button"
                      onClick={() => setTab("expenses")}
                      className="text-independence-700 underline underline-offset-2 hover:text-independence-800"
                    >
                      Edit
                    </button>
                  </>
                ) : isEditing ? (
                  <button
                    type="button"
                    onClick={() => setTab("expenses")}
                    className="text-independence-700 underline underline-offset-2 hover:text-independence-800"
                  >
                    Set by category
                  </button>
                ) : (
                  "Save first to set it by category"
                )}
              </p>
            </div>
          </div>
        </fieldset>

        <div className="grid grid-cols-[8rem_1fr] items-end gap-4 border-t border-gray-200 pt-4">
          <MoneyField
            id="scenario-allocation"
            label="Invested %"
            value={form.investmentAllocationPercent}
            onChange={(v) => handleChange("investmentAllocationPercent", v)}
          />
          <div className="pb-2 text-right">
            <div className="text-sm text-gray-600">Monthly contribution</div>
            <div
              className={`font-mono tabular-nums text-lg font-semibold ${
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
        <p className="-mt-3 text-xs text-gray-500">
          (Income + Bonus − Taxes − Expenses) ×{" "}
          {form.investmentAllocationPercent ?? 80}% of the surplus
        </p>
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
