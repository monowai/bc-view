import React from "react"
import { WorkScenario } from "types/independence"
import { usePrivacyMode } from "@hooks/usePrivacyMode"
import { formatCurrencySymbol } from "@lib/formatters"

const HIDDEN_VALUE = "****"

interface ScenarioCardProps {
  scenario: WorkScenario
  onEdit: (scenario: WorkScenario) => void
  onDelete: (scenario: WorkScenario) => void
  onSetCurrent: (scenarioId: string) => void
  /** Whether the plan being viewed runs on this scenario. */
  usedByPlan?: boolean
  /** Makes the plan run on this scenario; offered on the ones it does not. */
  onUse?: (scenario: WorkScenario) => void
}

export default function ScenarioCard({
  scenario,
  usedByPlan = false,
  onEdit,
  onDelete,
  onSetCurrent,
  onUse,
}: ScenarioCardProps): React.ReactElement {
  const { hideValues } = usePrivacyMode()
  const currency = scenario.currency || "$"

  const formatMoney = (value: number): string => {
    if (hideValues) return HIDDEN_VALUE
    return formatCurrencySymbol(Math.round(value), currency)
  }

  const netContribution = scenario.computedMonthlyContribution

  return (
    <div
      className={`bg-white rounded-xl shadow-md hover:shadow-lg transition-shadow p-6 ${
        usedByPlan ? "ring-2 ring-independence-500" : ""
      }`}
    >
      <div className="flex justify-between items-start mb-4">
        <div>
          <h3 className="text-lg font-semibold text-gray-900">
            {scenario.name}
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className="text-sm text-gray-500">{currency}</span>
            {usedByPlan && (
              <span className="inline-flex items-center whitespace-nowrap rounded-full bg-independence-100 px-2 py-0.5 text-xs font-medium text-independence-700">
                <i
                  aria-hidden="true"
                  className="fas fa-link mr-1 text-[10px] text-independence-700"
                ></i>
                In this plan
              </span>
            )}
            {scenario.isCurrent && !usedByPlan && (
              <span className="inline-flex items-center whitespace-nowrap rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">
                <i className="fas fa-check-circle mr-1 text-[10px] text-gray-400"></i>
                Current
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center space-x-1">
          <button
            onClick={() => onEdit(scenario)}
            className="text-gray-500 hover:text-gray-600 p-1.5"
            title="Edit scenario"
          >
            <i className="fas fa-edit text-xs"></i>
          </button>
          {/* svc-retire #229: the current scenario is deletable too — that is the
              only way back to plan-driven income. The delete is logical, so it
              can be restored from the recovery list. */}
          <button
            onClick={() => onDelete(scenario)}
            className="text-red-600 hover:text-red-900 p-1.5"
            title="Delete scenario"
          >
            <i className="fas fa-trash text-xs"></i>
          </button>
          {!scenario.isCurrent && (
            <button
              onClick={() => onSetCurrent(scenario.id)}
              className="text-gray-500 hover:text-independence-800 p-1.5"
              title="Set as current scenario"
            >
              <i className="fas fa-check-circle text-xs"></i>
            </button>
          )}
        </div>
      </div>

      <div className="space-y-2 mb-4">
        <div className="flex justify-between text-sm">
          <span className="text-gray-500">Income</span>
          <span
            className={`font-medium ${hideValues ? "text-gray-500" : "text-green-700"}`}
          >
            {formatMoney(scenario.workingIncomeMonthly)}
          </span>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-gray-500">Expenses</span>
          <span className={`font-medium ${hideValues ? "text-gray-500" : ""}`}>
            {formatMoney(scenario.workingExpensesMonthly)}
          </span>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-gray-500">Taxes</span>
          <span className={`font-medium ${hideValues ? "text-gray-500" : ""}`}>
            {formatMoney(scenario.taxesMonthly)}
          </span>
        </div>
        {scenario.bonusMonthly > 0 && (
          <div className="flex justify-between text-sm">
            <span className="text-gray-500">Bonus</span>
            <span
              className={`font-medium ${hideValues ? "text-gray-500" : "text-green-700"}`}
            >
              {formatMoney(scenario.bonusMonthly)}
            </span>
          </div>
        )}
        <div className="flex justify-between text-sm">
          <span className="text-gray-500">Invest %</span>
          <span className="font-medium">
            {Math.round(scenario.investmentAllocationPercent * 100)}%
          </span>
        </div>
      </div>

      {!usedByPlan && onUse && (
        <button
          type="button"
          onClick={() => onUse(scenario)}
          className="mb-3 text-sm font-medium text-independence-700 underline underline-offset-2 hover:text-independence-800"
        >
          Use in this plan
        </button>
      )}

      <div className="bg-gradient-to-r from-independence-50 to-independence-100 rounded-lg p-3 border border-independence-100">
        <div className="flex justify-between items-center">
          <span className="text-sm text-gray-600">
            <i className="fas fa-piggy-bank text-independence-700 mr-1"></i>
            Invested
          </span>
          <span
            className={`font-bold ${
              hideValues
                ? "text-gray-500"
                : netContribution >= 0
                  ? "text-independence-700"
                  : "text-red-600"
            }`}
          >
            {formatMoney(netContribution)}
            <span className="text-xs font-normal text-gray-500">/mo</span>
          </span>
        </div>
      </div>
    </div>
  )
}
