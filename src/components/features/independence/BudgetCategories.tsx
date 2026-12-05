import React, { useEffect, useMemo, useState } from "react"
import useSWR from "swr"
import type { PlanExpense, PlanExpenseRequest } from "types/independence"
import Dialog from "@components/ui/Dialog"
import { INPUT_CLS_COMPACT } from "@utils/ui/formClasses"
import { formatCurrencySymbol } from "@lib/formatters"
import { useExpenseCategories } from "./useExpenseCategories"
import type { BudgetSource } from "./budgetSources"

/**
 * A monthly budget by category: the system categories in order, then the
 * owner's own, each saved to [source] when its field is left. A work plan's
 * and a stage plan's budgets share this table; the source decides where the
 * rows live, their phase and whether they keep a day of the month.
 */
interface BudgetCategoriesProps {
  source: BudgetSource
  currency: string
  /** Whether there is any category; the owner's total is then the server's. */
  onCategorisedChange?: (categorised: boolean) => void
  /** Called after each change, so the caller can re-read what it made stale. */
  onChanged?: () => void
  /** The owner's Monthly Expenses, as svc-retire totalled them; omit to show none. */
  total?: number
}

/** Every day a month can have; a shorter month uses its last day. */
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1)

const WITH_THE_REST = "With the rest"

interface Row {
  categoryLabelId: string
  categoryName: string
  sortOrder: number
  expense?: PlanExpense
}

export default function BudgetCategories({
  source,
  currency,
  onCategorisedChange,
  onChanged,
  total,
}: BudgetCategoriesProps): React.ReactElement | null {
  const { labels } = useExpenseCategories()
  const { data: expensesResp, mutate: refreshExpenses } = useSWR<PlanExpense[]>(
    source.readKey,
    source.read,
  )
  const expenses = useMemo(() => expensesResp ?? [], [expensesResp])

  const [edits, setEdits] = useState<Record<string, string>>({})
  const [newName, setNewName] = useState("")
  const [newAmount, setNewAmount] = useState("")
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const categorised = expenses.length > 0
  useEffect(() => {
    if (expensesResp) onCategorisedChange?.(categorised)
  }, [expensesResp, categorised, onCategorisedChange])

  const rows: Row[] = useMemo(() => {
    const byLabel = new Map(expenses.map((e) => [e.categoryLabelId, e]))
    const system = (labels ?? [])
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
  }, [labels, expenses])

  const valueOf = (row: Row): string =>
    edits[row.categoryLabelId] ??
    (row.expense ? String(row.expense.monthlyAmount) : "")

  const save = async (
    row: Row,
    amount: number,
    dueDay: number | null = row.expense?.dueDay ?? null,
  ): Promise<boolean> => {
    const existing = row.expense
    if (
      existing &&
      existing.monthlyAmount === amount &&
      (existing.dueDay ?? null) === dueDay
    )
      return true
    if (!existing && amount === 0) return true
    const request: PlanExpenseRequest = {
      ...(source.dueDays && { dueDay }),
      categoryLabelId: row.categoryLabelId,
      categoryName: row.categoryName,
      monthlyAmount: amount,
      currency: existing?.currency ?? currency,
      sortOrder: row.sortOrder,
      expensePhase: source.expensePhase,
    }
    setSaving(row.categoryLabelId)
    setError(null)
    try {
      const res = !existing
        ? await source.add(request)
        : amount === 0
          ? await source.remove(existing.id)
          : await source.update(existing.id, request)
      if (!res.ok) throw new Error(`Save failed: ${res.status}`)
      setEdits((prev) => {
        const next = { ...prev }
        delete next[row.categoryLabelId]
        return next
      })
      await refreshExpenses()
      onChanged?.()
      return true
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Save failed")
      return false
    } finally {
      setSaving(null)
    }
  }

  const addCustom = async (): Promise<void> => {
    const name = newName.trim()
    const amount = parseFloat(newAmount) || 0
    if (!name || amount <= 0) return
    const saved = await save(
      {
        categoryLabelId: `custom-${Date.now()}`,
        categoryName: name,
        sortOrder: rows.length,
      },
      amount,
    )
    if (!saved) return
    setNewName("")
    setNewAmount("")
  }

  if (!labels || !expensesResp) return null

  return (
    <div className="space-y-2">
      {error && (
        <div role="alert">
          <Dialog.ErrorAlert message={error} />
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
            {source.dueDays && <span className="w-32 pl-2">Paid on</span>}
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
              className={`${INPUT_CLS_COMPACT} w-24 text-right font-mono tabular-nums`}
            />
            {source.dueDays && (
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
                className={`${INPUT_CLS_COMPACT} w-32 disabled:bg-gray-50 disabled:text-gray-300`}
              >
                <option value="">{WITH_THE_REST}</option>
                {DAYS.map((d) => (
                  <option key={d} value={d}>
                    Day {d}
                  </option>
                ))}
              </select>
            )}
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
            className={`${INPUT_CLS_COMPACT} w-44`}
          />
          <input
            type="number"
            min={0}
            step="any"
            value={newAmount}
            onChange={(e) => setNewAmount(e.target.value)}
            placeholder="0"
            aria-label="New category monthly amount"
            className={`${INPUT_CLS_COMPACT} w-24 text-right font-mono tabular-nums`}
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
        {categorised && total !== undefined && (
          <div className="flex items-baseline gap-3 text-sm font-semibold text-gray-900">
            <span>Monthly Expenses</span>
            <span className="font-mono tabular-nums">
              {formatCurrencySymbol(Math.round(total), currency)}
            </span>
          </div>
        )}
      </div>
      <details className="text-sm text-gray-600">
        <summary className="cursor-pointer select-none text-independence-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-independence-500">
          How this works
        </summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {source.howItWorks.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </details>
    </div>
  )
}
