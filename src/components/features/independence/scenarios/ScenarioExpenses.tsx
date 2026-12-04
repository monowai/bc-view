import React, { useEffect, useMemo, useState } from "react"
import useSWR from "swr"
import { CategoryLabelsResponse, PlanExpense } from "types/independence"
import { simpleFetcher } from "@utils/api/fetchHelper"
import {
  addWorkScenarioExpense,
  deleteWorkScenarioExpense,
  expenseCategoriesKey,
  updateWorkScenarioExpense,
  workScenarioExpensesKey,
} from "@utils/api/client/independence"

/**
 * Monthly expenses by category for a work plan. These rows are the spend
 * budget while the owner is working, and svc-retire sets the work plan's
 * Monthly Expenses to their total, so the editor shows that figure read-only
 * once any category is in place.
 */
interface ScenarioExpensesProps {
  scenarioId: string
  currency: string
  /** Whether the work plan has any category; its total is then the server's. */
  onCategorisedChange: (categorised: boolean) => void
  /** Called after each change, so the editor can re-read the server's total. */
  onChanged: () => void
  /** The work plan's Monthly Expenses, as svc-retire totalled them. */
  total: number
}

/** Every day a month can have; a shorter month uses its last day. */
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1)

const WITH_THE_REST = "With the rest"

/** How a work plan's categories are used, for the curious; closed until asked. */
const HOW_IT_WORKS = [
  "Each category is your monthly spend budget while you work. Together they set the work plan's Monthly Expenses.",
  "A figure is saved when you leave its field. Clear it to remove the category.",
  "Choose a day for an expense that leaves your account on a set date, such as rent. Each new month's spend sheet dates it on that day, or on the month's last day when the month is shorter, and it is withdrawn on its own.",
  "With the rest: paid together with the month's other spend.",
  "A day can be chosen once the category has an amount.",
]

interface Row {
  categoryLabelId: string
  categoryName: string
  sortOrder: number
  expense?: PlanExpense
}

export default function ScenarioExpenses({
  scenarioId,
  currency,
  onCategorisedChange,
  onChanged,
  total,
}: ScenarioExpensesProps): React.ReactElement | null {
  const expensesKey = workScenarioExpensesKey(scenarioId)
  const { data: categoriesResp } = useSWR<CategoryLabelsResponse>(
    expenseCategoriesKey,
    simpleFetcher(expenseCategoriesKey),
  )
  const { data: expensesResp, mutate: refreshExpenses } = useSWR<PlanExpense[]>(
    expensesKey,
    simpleFetcher(expensesKey),
  )
  const expenses = useMemo(() => expensesResp ?? [], [expensesResp])

  const [edits, setEdits] = useState<Record<string, string>>({})
  const [newName, setNewName] = useState("")
  const [newAmount, setNewAmount] = useState("")
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const categorised = expenses.length > 0
  useEffect(() => {
    if (expensesResp) onCategorisedChange(categorised)
  }, [expensesResp, categorised, onCategorisedChange])

  const rows: Row[] = useMemo(() => {
    const byLabel = new Map(expenses.map((e) => [e.categoryLabelId, e]))
    const system = (categoriesResp?.data || [])
      .filter((c) => c.ownerId.toUpperCase() === "SYSTEM")
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((c) => ({
        categoryLabelId: c.id,
        categoryName: c.name,
        sortOrder: c.sortOrder,
        expense: byLabel.get(c.id),
      }))
    const systemIds = new Set(system.map((r) => r.categoryLabelId))
    const others = expenses
      .filter((e) => !systemIds.has(e.categoryLabelId))
      .map((e) => ({
        categoryLabelId: e.categoryLabelId,
        categoryName: e.categoryName,
        sortOrder: e.sortOrder,
        expense: e,
      }))
    return [...system, ...others]
  }, [categoriesResp, expenses])

  const valueOf = (row: Row): string =>
    edits[row.categoryLabelId] ??
    (row.expense ? String(row.expense.monthlyAmount) : "")

  const save = async (
    row: Row,
    amount: number,
    dueDay: number | null = row.expense?.dueDay ?? null,
  ): Promise<void> => {
    const existing = row.expense
    if (
      existing &&
      existing.monthlyAmount === amount &&
      (existing.dueDay ?? null) === dueDay
    )
      return
    if (!existing && amount === 0) return
    const request = {
      dueDay,
      categoryLabelId: row.categoryLabelId,
      categoryName: row.categoryName,
      monthlyAmount: amount,
      currency: existing?.currency ?? currency,
      sortOrder: row.sortOrder,
      expensePhase: "WORKING",
    }
    setSaving(row.categoryLabelId)
    setError(null)
    try {
      const res = !existing
        ? await addWorkScenarioExpense(scenarioId, request)
        : amount === 0
          ? await deleteWorkScenarioExpense(scenarioId, existing.id)
          : await updateWorkScenarioExpense(scenarioId, existing.id, request)
      if (!res.ok) throw new Error(`Save failed: ${res.status}`)
      setEdits((prev) => {
        const next = { ...prev }
        delete next[row.categoryLabelId]
        return next
      })
      await refreshExpenses()
      onChanged()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Save failed")
    } finally {
      setSaving(null)
    }
  }

  const addCustom = async (): Promise<void> => {
    const name = newName.trim()
    const amount = parseFloat(newAmount) || 0
    if (!name || amount <= 0) return
    await save(
      {
        categoryLabelId: `custom-${Date.now()}`,
        categoryName: name,
        sortOrder: rows.length,
      },
      amount,
    )
    setNewName("")
    setNewAmount("")
  }

  if (!categoriesResp || !expensesResp) return null

  return (
    <div className="space-y-2">
      {error && (
        <div
          role="alert"
          className="text-sm text-red-600 border border-red-200 bg-red-50 rounded px-2 py-1"
        >
          {error}
        </div>
      )}
      <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
        {[0, 1].map((column) => (
          <div
            key={column}
            aria-hidden={column === 1}
            className={`items-center gap-2 text-xs text-gray-500 ${
              column === 1 ? "hidden md:flex" : "flex"
            }`}
          >
            <span className="flex-1">Category</span>
            <span className="w-24 pr-2 text-right">{currency} / month</span>
            <span className="w-32 pl-2">Paid on</span>
          </div>
        ))}
      </div>
      {/* Fills top to bottom, then the second column, keeping the categories' order. */}
      <ul className="gap-x-8 md:columns-2">
        {rows.map((row) => (
          <li
            key={row.categoryLabelId}
            className="flex break-inside-avoid items-center gap-2 border-b border-gray-100 py-1"
          >
            <label
              htmlFor={`expense-${row.categoryLabelId}`}
              className="min-w-0 flex-1 truncate text-sm text-gray-700"
            >
              {row.categoryName}
              {row.expense && row.expense.currency !== currency && (
                <span className="ml-2 text-xs text-gray-500">
                  {row.expense.currency}
                </span>
              )}
            </label>
            <input
              id={`expense-${row.categoryLabelId}`}
              type="number"
              min={0}
              step="any"
              value={valueOf(row)}
              placeholder="0"
              aria-label={`Monthly ${row.categoryName}`}
              onChange={(e) =>
                setEdits((prev) => ({
                  ...prev,
                  [row.categoryLabelId]: e.target.value,
                }))
              }
              onBlur={() => save(row, parseFloat(valueOf(row)) || 0)}
              disabled={saving === row.categoryLabelId}
              className="w-24 border border-gray-300 rounded-md px-2 py-1 text-right text-sm font-mono tabular-nums focus:ring-2 focus:ring-independence-500 focus:border-independence-500"
            />
            <select
              aria-label={`${row.categoryName} paid on`}
              title={
                row.expense
                  ? "The day it leaves your account each month"
                  : "Give it an amount first"
              }
              disabled={!row.expense || saving === row.categoryLabelId}
              value={row.expense?.dueDay ?? ""}
              onChange={(e) =>
                row.expense &&
                save(
                  row,
                  row.expense.monthlyAmount,
                  e.target.value ? Number(e.target.value) : null,
                )
              }
              className="w-32 rounded-md border border-gray-300 px-2 py-1 text-sm focus:ring-2 focus:ring-independence-500 focus:border-independence-500 disabled:bg-gray-50 disabled:text-gray-300"
            >
              <option value="">{WITH_THE_REST}</option>
              {DAYS.map((d) => (
                <option key={d} value={d}>
                  Day {d}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 pt-1">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Another category"
            aria-label="New category name"
            className="w-44 border border-gray-300 rounded-md px-2 py-1 text-sm focus:ring-2 focus:ring-independence-500 focus:border-independence-500"
          />
          <input
            type="number"
            min={0}
            step="any"
            value={newAmount}
            onChange={(e) => setNewAmount(e.target.value)}
            placeholder="0"
            aria-label="New category monthly amount"
            className="w-24 border border-gray-300 rounded-md px-2 py-1 text-right text-sm font-mono tabular-nums focus:ring-2 focus:ring-independence-500 focus:border-independence-500"
          />
          <button
            type="button"
            onClick={addCustom}
            disabled={!newName.trim() || !(parseFloat(newAmount) > 0)}
            className="px-1 text-sm font-medium text-independence-700 hover:text-independence-800 disabled:cursor-not-allowed disabled:text-gray-300"
          >
            Add
          </button>
        </div>
        {categorised && (
          <div className="flex items-baseline gap-3 text-sm font-semibold text-gray-900">
            <span>Monthly Expenses</span>
            <span className="font-mono tabular-nums">
              {currency} {total.toLocaleString()}
            </span>
          </div>
        )}
      </div>
      <details className="text-sm text-gray-600">
        <summary className="cursor-pointer select-none text-independence-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-independence-500">
          How this works
        </summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {HOW_IT_WORKS.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </details>
    </div>
  )
}
