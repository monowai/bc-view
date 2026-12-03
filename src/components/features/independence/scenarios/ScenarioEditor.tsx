import React, { useState, useCallback } from "react"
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
      maxWidth="md"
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

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Scenario Name
          </label>
          <input
            type="text"
            value={form.name}
            onChange={(e) => handleChange("name", e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-independence-500 focus:border-independence-500"
            placeholder="e.g. My Job"
            autoFocus
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Gross Monthly Income
            </label>
            <input
              type="number"
              min={0}
              value={form.workingIncomeMonthly ?? 0}
              onChange={(e) =>
                handleChange(
                  "workingIncomeMonthly",
                  parseFloat(e.target.value) || 0,
                )
              }
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-independence-500 focus:border-independence-500"
            />
            <p className="mt-1 text-xs text-gray-500">{grossIncomeHint}</p>
          </div>
          <div>
            <label
              htmlFor="scenario-expenses"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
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
              className={`w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-independence-500 focus:border-independence-500 ${
                categorised ? "bg-gray-50 text-gray-600" : ""
              }`}
            />
            <p className="mt-1 text-xs text-gray-500">
              {categorised
                ? "Total of your categories below"
                : isEditing
                  ? "Or set it by category below"
                  : "Save first to set it by category"}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Monthly Taxes
            </label>
            <input
              type="number"
              min={0}
              value={form.taxesMonthly ?? 0}
              onChange={(e) =>
                handleChange("taxesMonthly", parseFloat(e.target.value) || 0)
              }
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-independence-500 focus:border-independence-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Monthly Bonus (avg)
            </label>
            <input
              type="number"
              min={0}
              value={form.bonusMonthly ?? 0}
              onChange={(e) =>
                handleChange("bonusMonthly", parseFloat(e.target.value) || 0)
              }
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-independence-500 focus:border-independence-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Investment Allocation %
            </label>
            <input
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
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-independence-500 focus:border-independence-500"
            />
            <p className="text-xs text-gray-500 mt-1">
              % of surplus allocated to investments
            </p>
          </div>
          <div>
            <label
              htmlFor="scenario-currency"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              Currency
            </label>
            <select
              id="scenario-currency"
              value={form.currency ?? FALLBACK_CURRENCY}
              onChange={(e) => handleChange("currency", e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-independence-500 focus:border-independence-500"
            >
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </div>
        </div>

        {isEditing && scenario && (
          <div className="border-t border-gray-200 pt-4">
            <h4 className="text-sm font-semibold text-gray-700 mb-2">
              Expenses by category
            </h4>
            <ScenarioExpenses
              scenarioId={scenario.id}
              currency={form.currency || FALLBACK_CURRENCY}
              onCategorisedChange={setCategorised}
              onChanged={refreshTotal}
            />
          </div>
        )}

        {isEditing && scenario && (
          <div className="border-t border-gray-200 pt-4">
            <h4 className="text-sm font-semibold text-gray-700 mb-2">
              Pension contributions
            </h4>
            <ScenarioContributions
              scenarioId={scenario.id}
              currency={form.currency || FALLBACK_CURRENCY}
              monthlySalary={form.workingIncomeMonthly}
              currentAge={currentAge}
            />
          </div>
        )}

        <div className="bg-gradient-to-r from-independence-50 to-independence-100 rounded-lg p-3 border border-independence-100">
          <div className="flex justify-between items-center">
            <span className="text-sm text-gray-600">
              <i className="fas fa-piggy-bank text-independence-700 mr-1"></i>
              Computed Monthly Contribution
            </span>
            <span
              className={`font-bold ${
                contribution >= 0 ? "text-independence-700" : "text-red-600"
              }`}
            >
              {form.currency || "$"}
              {Math.abs(contribution).toLocaleString()}
              {contribution < 0 && (
                <span className="text-xs font-normal text-red-600 ml-1">
                  (deficit)
                </span>
              )}
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            (Income + Bonus - Expenses - Taxes) x{" "}
            {form.investmentAllocationPercent ?? 80}%
          </p>
        </div>
      </div>
    </Dialog>
  )
}
