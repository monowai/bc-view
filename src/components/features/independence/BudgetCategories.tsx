import React, { useEffect, useMemo, useState } from "react"
import useSWR from "swr"
import type { PlanExpense, PlanExpenseRequest } from "types/independence"
import ConfirmDialog from "@components/ui/ConfirmDialog"
import Dialog from "@components/ui/Dialog"
import RowSafePortal from "@components/ui/RowSafePortal"
import { INPUT_CLS_COMPACT } from "@utils/ui/formClasses"
import { formatCurrencySymbol } from "@lib/formatters"
import { useExpenseCategories } from "./useExpenseCategories"
import type { BudgetSource } from "./budgetSources"
import DueDaySelect from "./DueDaySelect"
import NewCategoryDialog from "./NewCategoryDialog"

/**
 * A monthly budget by category: the system categories in order, then the
 * owner's own. A figure is saved to [source] when its field is left; one of the
 * owner's own is added in a dialog and removed only once confirmed. A work plan's
 * and a stage plan's budgets share this table; the source decides where the
 * rows live and their phase.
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

interface Row {
  categoryLabelId: string
  categoryName: string
  sortOrder: number
  expense?: PlanExpense
  /** The owner's own category, which can be removed; a standard one is always listed. */
  own?: boolean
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
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<Row | null>(null)
  const [removeError, setRemoveError] = useState<string | null>(null)
  /** The categories being written, by label id: more than one can be at once. */
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set())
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
        own: true,
      }))
    return [...system, ...others]
  }, [labels, expenses])

  const valueOf = (row: Row): string =>
    edits[row.categoryLabelId] ??
    (row.expense ? String(row.expense.monthlyAmount) : "")

  const clearEdit = (row: Row): void =>
    setEdits((prev) => {
      const next = { ...prev }
      delete next[row.categoryLabelId]
      return next
    })

  /** Writes [row]'s figure and day, zero removing it; answers why it could not, or null. */
  const write = async (
    row: Row,
    amount: number,
    dueDay: number | null = row.expense?.dueDay ?? null,
  ): Promise<string | null> => {
    const existing = row.expense
    if (
      existing &&
      existing.monthlyAmount === amount &&
      (existing.dueDay ?? null) === dueDay
    )
      return null
    if (!existing && amount === 0) return null
    const request: PlanExpenseRequest = {
      dueDay,
      categoryLabelId: row.categoryLabelId,
      categoryName: row.categoryName,
      monthlyAmount: amount,
      currency: existing?.currency ?? currency,
      sortOrder: row.sortOrder,
      expensePhase: source.expensePhase,
    }
    setSaving((prev) => new Set(prev).add(row.categoryLabelId))
    setError(null)
    try {
      const res = !existing
        ? await source.add(request)
        : amount === 0
          ? await source.remove(existing.id)
          : await source.update(existing.id, request)
      if (!res.ok) throw new Error(`Save failed: ${res.status}`)
      clearEdit(row)
      await refreshExpenses()
      onChanged?.()
      return null
    } catch (err: unknown) {
      return err instanceof Error ? err.message : "Save failed"
    } finally {
      setSaving((prev) => {
        const next = new Set(prev)
        next.delete(row.categoryLabelId)
        return next
      })
    }
  }

  const save = async (
    row: Row,
    amount: number,
    dueDay?: number | null,
  ): Promise<void> => setError(await write(row, amount, dueDay))

  /** A cleared figure takes one of the owner's own off the list, so it asks first. */
  const leaveFigure = (row: Row, input: HTMLInputElement): void => {
    if (!input.validity.valid) {
      setError(`Enter zero or more for ${row.categoryName}`)
      return
    }
    const amount = parseFloat(valueOf(row)) || 0
    if (row.own && amount === 0) setRemoving(row)
    else void save(row, amount)
  }

  const addCustom = (name: string, amount: number): Promise<string | null> =>
    write(
      {
        categoryLabelId: `custom-${Date.now()}`,
        categoryName: name,
        sortOrder: rows.length,
      },
      amount,
    )

  const closeRemove = (): void => {
    if (removing) clearEdit(removing)
    setRemoving(null)
    setRemoveError(null)
  }

  const confirmRemove = async (): Promise<void> => {
    if (!removing) return
    const failure = await write(removing, 0)
    if (failure === null) closeRemove()
    else setRemoveError(failure)
  }

  if (!labels || !expensesResp) return null

  const removable = rows.some((r) => r.own)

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
            <span className="w-20 sm:w-24 pr-2 text-right">
              {currency} / month
            </span>
            <span className="w-32 pl-2">Paid on</span>
            {removable && <span className="w-7 shrink-0" />}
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
              onBlur={(e) => leaveFigure(row, e.currentTarget)}
              disabled={saving.has(row.categoryLabelId)}
              className={`${INPUT_CLS_COMPACT} w-20 sm:w-24 text-right font-mono tabular-nums`}
            />
            <DueDaySelect
              categoryName={row.categoryName}
              value={row.expense?.dueDay ?? null}
              enabled={Boolean(row.expense)}
              disabled={saving.has(row.categoryLabelId)}
              onChange={(dueDay) =>
                row.expense && save(row, row.expense.monthlyAmount, dueDay)
              }
              className={`${INPUT_CLS_COMPACT} w-32`}
            />
            {removable && (
              <span className="w-7 shrink-0">
                {row.own && (
                  <button
                    type="button"
                    aria-label={`Remove ${row.categoryName}`}
                    title={`Remove ${row.categoryName}`}
                    onClick={() => setRemoving(row)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-500 hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-independence-500"
                  >
                    <i className="fas fa-trash text-xs" aria-hidden="true" />
                  </button>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 pt-1">
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="-ml-2 inline-flex items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium text-independence-700 hover:bg-gray-100 hover:text-independence-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-independence-500"
        >
          <i className="fas fa-plus text-xs" aria-hidden="true" />
          Add category
        </button>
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
      {adding && (
        <RowSafePortal>
          <NewCategoryDialog
            currency={currency}
            taken={rows.map((r) => r.categoryName)}
            onSave={addCustom}
            onClose={() => setAdding(false)}
          />
        </RowSafePortal>
      )}
      {removing && (
        <RowSafePortal>
          <ConfirmDialog
            title={`Remove ${removing.categoryName}?`}
            message="It comes off this budget. A month already recorded keeps its spend on it until you save that month again."
            confirmLabel="Remove"
            loadingLabel="Removing..."
            isSubmitting={saving.has(removing.categoryLabelId)}
            error={removeError}
            onConfirm={confirmRemove}
            onCancel={closeRemove}
            zClass="z-[60]"
          />
        </RowSafePortal>
      )}
    </div>
  )
}
