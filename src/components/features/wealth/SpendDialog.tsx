import React, { useState } from "react"
import Dialog from "@components/ui/Dialog"
import MathInput from "@components/ui/MathInput"
import type {
  SpendAccountRef,
  SpendDebit,
  SpendEntry,
} from "types/independence"
import { saveSpend } from "@utils/api/client/independence"
import {
  formatSpendMoney,
  monthLabel,
  monthOf,
  monthStart,
} from "@lib/independence/spendSummary"
import type {
  SpendAccount,
  SpendCategory,
} from "@components/features/wealth/useSpendLog"
import { useAccountPortfolios } from "@components/features/wealth/useAccountPortfolios"
import dynamic from "next/dynamic"
import ChartPlaceholder from "@components/ui/ChartPlaceholder"

const SpendHistoryChart = dynamic(
  () => import("@components/features/wealth/SpendHistoryChart"),
  { ssr: false, loading: () => <ChartPlaceholder heightClass="h-64" /> },
)

interface SpendDialogProps {
  /** The user's expense categories: one row each. */
  categories: SpendCategory[]
  /** The plan's monthly budget by category; empty when there is no plan. */
  budgets: Record<string, number>
  /** Spend already recorded, any months. */
  entries: SpendEntry[]
  /** The currency spend is recorded in. */
  currency: string
  currencySymbol: string
  /** `YYYY-MM` to open on. */
  initialMonth: string
  /** `YYYY-MM`, oldest first: the months the History tab charts. */
  historyMonths: string[]
  /** The budget's currency; a budget in another currency is not compared. */
  planCurrency: string | null
  /** The plan's expenses failed to load. */
  budgetsUnavailable: boolean
  /** The expense categories failed to load. */
  categoriesUnavailable: boolean
  /** Bank accounts the month's actual total may be debited from. */
  accounts: SpendAccount[]
  /** Withdrawals already posted, one per debited month. */
  debits: SpendDebit[]
  /** The account the user last chose to debit; null when none. */
  rememberedAccount: SpendAccountRef | null
  onClose: () => void
  onSaved: () => void
}

interface RowValues {
  actual: number | null
}

const INPUT_CLS =
  "w-28 rounded border border-gray-300 px-2 py-0.5 text-right font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-independence-500"

function shiftMonth(month: string, delta: number): string {
  return monthOf(monthStart(month, delta))
}

/**
 * The month's rows: every listed category, then any category recorded for
 * the month that is no longer listed. A save replaces the whole month, so a
 * recorded category must stay on screen or the save would drop it.
 */
function monthCategories(
  categories: SpendCategory[],
  entries: SpendEntry[],
  month: string,
): SpendCategory[] {
  const listed = new Set(categories.map((c) => c.categoryLabelId))
  const recorded = entries
    .filter((e) => e.month === month && !listed.has(e.categoryLabelId))
    .map((e) => ({
      categoryLabelId: e.categoryLabelId,
      categoryName: e.categoryName,
    }))
  return [...categories, ...recorded]
}

/**
 * A month's opening rows: what was recorded (or svc-retire estimated). A month
 * with nothing yet starts at the budget, so the user only changes what differs.
 */
function seedRows(
  categories: SpendCategory[],
  entries: SpendEntry[],
  month: string,
  budgets: Record<string, number>,
): Record<string, RowValues> {
  const rows: Record<string, RowValues> = {}
  // Once a month has figures, a category without one is unrecorded, not budget.
  const fromBudget = !entries.some((e) => e.month === month && e.actual != null)
  for (const c of categories) {
    const e = entries.find(
      (x) => x.month === month && x.categoryLabelId === c.categoryLabelId,
    )
    rows[c.categoryLabelId] = {
      actual:
        e?.actual ?? (fromBudget ? (budgets[c.categoryLabelId] ?? null) : null),
    }
  }
  return rows
}

/** The month's figures are all svc-retire's estimates, none recorded by the user. */
function isEstimatedMonth(entries: SpendEntry[], month: string): boolean {
  const actuals = entries.filter((e) => e.month === month && e.actual != null)
  return actuals.length > 0 && actuals.every((e) => e.estimated)
}

/**
 * The account a month opens on: the one it was debited from, else the one
 * chosen earlier in this dialog, else the one the user last saved with
 * (svc-retire remembers it, "no account" included).
 */
function defaultAccount(
  monthDebit: SpendDebit | undefined,
  chosen: string | null,
  remembered: SpendAccountRef | null,
  accounts: SpendAccount[],
): string {
  const known = (id: string | undefined): boolean =>
    accounts.some((a) => a.id === id)
  if (known(monthDebit?.cashAssetId)) return monthDebit?.cashAssetId as string
  if (chosen !== null) return chosen
  return known(remembered?.cashAssetId)
    ? (remembered?.cashAssetId as string)
    : ""
}

/** More categories than this lay out in two columns, not one long list. */
const SINGLE_COLUMN_MAX = 6

/** Category, budget, copy button, actual input. */
const ROW_GRID =
  "grid grid-cols-[minmax(0,1fr)_auto_1.75rem_auto] items-center gap-x-2"

/** The portfolio [ref] posted [accountId] into, when it is that account. */
const portfolioFor = (
  ref: SpendAccountRef | null | undefined,
  accountId: string,
): string | undefined =>
  ref?.cashAssetId === accountId ? ref.portfolioId : undefined

type SpendTab = "month" | "history"

/**
 * Record a month's actual spend by category, set against the primary plan's
 * budget when there is one. A month opens on what was recorded (or svc-retire
 * estimated); a month with nothing yet starts at the budget, so the user only
 * changes what differs. One number per category per month, not a transaction
 * log. The History tab charts the recorded months. The log is the user's actual
 * outgoings, not a plan's.
 */
export default function SpendDialog(
  props: SpendDialogProps,
): React.ReactElement {
  const [month, setMonth] = useState(props.initialMonth)
  const [tab, setTab] = useState<SpendTab>("month")
  // The account picked in this dialog carries to the other months it visits.
  const [chosenAccount, setChosenAccount] = useState<string | null>(null)
  // Keyed by month so each month starts from its own recorded figures.
  return (
    <SpendMonthForm
      key={month}
      {...props}
      month={month}
      chosenAccount={chosenAccount}
      onAccountChosen={setChosenAccount}
      onMonthChange={(delta) => setMonth(shiftMonth(month, delta))}
      tab={tab}
      onTabChange={setTab}
    />
  )
}

function SpendMonthForm({
  categories: listed,
  budgets: planBudgets,
  entries,
  currency,
  currencySymbol,
  month,
  onMonthChange,
  historyMonths,
  planCurrency,
  budgetsUnavailable,
  categoriesUnavailable,
  accounts,
  debits,
  rememberedAccount,
  chosenAccount,
  onAccountChosen,
  tab,
  onTabChange,
  onClose,
  onSaved,
}: SpendDialogProps & {
  month: string
  onMonthChange: (delta: number) => void
  chosenAccount: string | null
  onAccountChosen: (accountId: string) => void
  tab: SpendTab
  onTabChange: (tab: SpendTab) => void
}): React.ReactElement {
  // A budget in another currency cannot be set against the log.
  const otherCurrency = planCurrency !== null && planCurrency !== currency
  const budgets = otherCurrency ? {} : planBudgets
  const [categories] = useState(() => monthCategories(listed, entries, month))
  const [rows, setRows] = useState(() =>
    seedRows(categories, entries, month, budgets),
  )
  const [estimated] = useState(() => isEstimatedMonth(entries, month))
  const [saving, setSaving] = useState(false)
  const monthDebit = debits.find((d) => d.month === month)
  const [accountId, setAccountId] = useState(() =>
    defaultAccount(monthDebit, chosenAccount, rememberedAccount, accounts),
  )
  const [portfolioPick, setPortfolioPick] = useState("")
  const holders = useAccountPortfolios(accountId)
  // Explicit pick, else where this account was posted before (this month, then
  // the remembered choice), else the first portfolio holding it.
  const portfolioId =
    [
      portfolioPick,
      portfolioFor(monthDebit, accountId),
      portfolioFor(rememberedAccount, accountId),
    ].find((id) => holders.portfolios.some((p) => p.id === id)) ??
    holders.portfolios[0]?.id ??
    ""
  const accountName = accounts.find((a) => a.id === accountId)?.name
  const debitBlocked =
    accountId !== "" && (holders.isLoading || portfolioId === "")
  const [error, setError] = useState<string | null>(null)

  const money = (n: number): string => formatSpendMoney(n, currencySymbol)
  /** An amount, or a dash when there is none. */
  const moneyOrDash = (n: number | null | undefined): string =>
    n == null ? "—" : money(n)
  const hasBudget = categories.some((c) => budgets[c.categoryLabelId] != null)
  const sum = (pick: (r: RowValues) => number | null): number =>
    Object.values(rows).reduce((t, r) => t + (pick(r) ?? 0), 0)
  const totalBudget = categories.reduce(
    (t, c) => t + (budgets[c.categoryLabelId] ?? 0),
    0,
  )
  const totalActual = sum((r) => r.actual)
  // A blank category is unrecorded, not unspent: compare only what is filled in.
  const budgetRecorded = categories.reduce(
    (t, c) =>
      t +
      (rows[c.categoryLabelId].actual != null
        ? (budgets[c.categoryLabelId] ?? 0)
        : 0),
    0,
  )

  const setActual = (id: string, actual: number): void =>
    setRows((prev) => ({ ...prev, [id]: { ...prev[id], actual } }))

  const columns = categories.length > SINGLE_COLUMN_MAX ? 2 : 1
  const perColumn = Math.ceil(categories.length / columns)
  const columnGroups = Array.from({ length: columns }, (_, i) =>
    categories.slice(i * perColumn, (i + 1) * perColumn),
  )

  const categoryRow = (b: SpendCategory): React.ReactElement => {
    const budget = budgets[b.categoryLabelId]
    const actual = rows[b.categoryLabelId].actual
    return (
      <div
        key={b.categoryLabelId}
        role="row"
        className={`${ROW_GRID} border-b border-gray-100 px-3 py-1`}
      >
        <span role="cell" className="truncate text-gray-900">
          {b.categoryName}
        </span>
        <span
          role="cell"
          className="text-right font-mono tabular-nums text-gray-600"
          data-testid={`budget-${b.categoryLabelId}`}
        >
          {moneyOrDash(budget)}
        </span>
        <span role="cell" className="flex justify-center">
          {budget != null && (
            <button
              type="button"
              aria-label={`Use budget for ${b.categoryName}`}
              title="Use budget"
              disabled={actual === budget}
              onClick={() => setActual(b.categoryLabelId, budget)}
              className="flex h-6 w-6 items-center justify-center rounded text-gray-500 transition-colors hover:bg-gray-100 hover:text-independence-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-independence-500 disabled:pointer-events-none disabled:text-gray-300"
            >
              <i className="fas fa-arrow-right text-xs" aria-hidden="true" />
            </button>
          )}
        </span>
        <span role="cell" className="text-right">
          <MathInput
            aria-label={`${b.categoryName} actual`}
            className={INPUT_CLS}
            value={actual ?? ""}
            onChange={(n) => setActual(b.categoryLabelId, n)}
          />
        </span>
      </div>
    )
  }

  const save = async (): Promise<void> => {
    setSaving(true)
    setError(null)
    const request = {
      currency,
      entries: categories
        .map((c) => ({
          categoryLabelId: c.categoryLabelId,
          categoryName: c.categoryName,
          actual: rows[c.categoryLabelId].actual,
        }))
        .filter((e) => e.actual != null),
      debit: accountId ? { portfolioId, cashAssetId: accountId } : null,
    }
    const failed = `Could not save spend for ${monthLabel(month)}`
    try {
      const res = await saveSpend(month, request)
      if (res.ok) {
        onSaved()
      } else {
        // A refusal (400) carries the reason, such as the log's locked currency.
        const body: { message?: string } | null =
          res.status === 400 ? await res.json().catch(() => null) : null
        setError(body?.message || failed)
      }
    } catch {
      setError(failed)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      title={
        <span className="flex items-center justify-between gap-4 pr-2">
          Monthly Spend
          {tab === "month" && (
            <span className="flex items-center gap-1 text-base">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => onMonthChange(-1)}
                className="rounded px-2 py-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-independence-500"
              >
                <i className="fas fa-chevron-left text-sm" aria-hidden="true" />
              </button>
              <span className="w-36 text-center font-semibold text-gray-900">
                {monthLabel(month)}
              </span>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => onMonthChange(1)}
                className="rounded px-2 py-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-independence-500"
              >
                <i
                  className="fas fa-chevron-right text-sm"
                  aria-hidden="true"
                />
              </button>
            </span>
          )}
        </span>
      }
      onClose={onClose}
      maxWidth={columns === 2 ? "4xl" : "2xl"}
      scrollable
      footer={
        <>
          <Dialog.CancelButton onClick={onClose} label="Close" />
          {tab === "month" && (
            <Dialog.SubmitButton
              onClick={save}
              label="Save"
              loadingLabel="Saving…"
              isSubmitting={saving}
              disabled={
                categories.length === 0 || currency === "" || debitBlocked
              }
              variant="green"
            />
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-x-6 border-b border-gray-200">
          <div role="tablist" className="flex gap-4">
            {(["month", "history"] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => onTabChange(t)}
                className={`-mb-px border-b-2 px-1 pb-2 text-sm ${tab === t ? "border-independence-500 font-medium text-gray-900" : "border-transparent text-gray-500 hover:text-gray-700"}`}
              >
                {t === "month" ? "Month" : "History"}
              </button>
            ))}
          </div>
          {accounts.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 pb-2 text-sm">
              <label className="flex items-center gap-2 text-gray-700">
                Debit from
                <select
                  aria-label="Debit from"
                  value={accountId}
                  onChange={(e) => {
                    setAccountId(e.target.value)
                    onAccountChosen(e.target.value)
                    setPortfolioPick("")
                  }}
                  className="rounded border border-gray-300 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-independence-500"
                >
                  <option value="">No account</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
              {holders.portfolios.length > 1 && (
                <label className="flex items-center gap-2 text-gray-700">
                  Portfolio
                  <select
                    aria-label="Portfolio"
                    value={portfolioId}
                    onChange={(e) => setPortfolioPick(e.target.value)}
                    className="rounded border border-gray-300 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-independence-500"
                  >
                    {holders.portfolios.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}
        </div>
        {tab === "month" && accountId === "" && (
          <p className="text-sm text-amber-700">
            Draft — this won&apos;t affect any account until you choose one to
            debit.
          </p>
        )}
        {accountId !== "" && holders.failed && (
          <p className="text-sm text-loss">
            Could not find which portfolio holds {accountName}, so it cannot be
            debited.
          </p>
        )}
        {accountId !== "" &&
          !holders.isLoading &&
          !holders.failed &&
          portfolioId === "" && (
            <p className="text-sm text-loss">
              {accountName} is not held in a portfolio, so it cannot be debited.
            </p>
          )}
        {tab === "history" ? (
          <SpendHistoryChart
            entries={entries}
            budgets={budgets}
            months={historyMonths}
            currencySymbol={currencySymbol}
          />
        ) : (
          <>
            <Dialog.ErrorAlert message={error} />
            {estimated && (
              <p className="text-sm text-gray-600">
                Estimated — change what differs, then save to record it
              </p>
            )}
            {otherCurrency && (
              <p className="text-sm text-gray-600">
                Spend is logged in {currency}, so it is not compared with your
                plan&apos;s {planCurrency} budget.
              </p>
            )}
            {budgetsUnavailable && (
              <p className="text-sm text-loss">
                Could not load your plan&apos;s budget. Try again later.
              </p>
            )}
            {categoriesUnavailable && (
              <p className="text-sm text-loss">
                Could not load your expense categories. Try again later.
              </p>
            )}
            {categories.length === 0 && !categoriesUnavailable && (
              <p className="text-sm text-gray-600">
                No expense categories yet.
              </p>
            )}
            <div
              role="table"
              aria-label="Spend by category"
              className="text-sm"
            >
              <div
                className={
                  columns === 2 ? "sm:grid sm:grid-cols-2 sm:gap-x-6" : ""
                }
              >
                {columnGroups.map((group, i) => (
                  <div key={i} role="rowgroup">
                    <div
                      role="row"
                      className={`${ROW_GRID} bg-gray-50 px-3 py-1.5 text-xs font-medium uppercase text-gray-500 ${i > 0 ? "hidden sm:grid" : ""}`}
                    >
                      <span role="columnheader">Category</span>
                      <span role="columnheader" className="text-right">
                        Budget
                      </span>
                      <span role="columnheader">
                        <span className="sr-only">Copy budget</span>
                      </span>
                      <span role="columnheader" className="text-right">
                        Actual
                      </span>
                    </div>
                    {group.map(categoryRow)}
                  </div>
                ))}
              </div>
              <div
                role="rowgroup"
                className="mt-1 border-t-2 border-gray-200 bg-gray-50 px-3 py-1.5"
              >
                <div
                  role="row"
                  className="flex flex-wrap items-baseline justify-end gap-x-8 gap-y-1"
                >
                  <span
                    role="rowheader"
                    className="mr-auto font-semibold text-gray-900"
                  >
                    Total
                  </span>
                  <span role="cell" className="text-gray-500">
                    Budget{" "}
                    <span className="font-mono font-semibold tabular-nums text-gray-900">
                      {moneyOrDash(hasBudget ? totalBudget : null)}
                    </span>
                  </span>
                  <span role="cell" className="text-gray-500">
                    Actual{" "}
                    <span
                      className="font-mono font-semibold tabular-nums text-gray-900"
                      data-testid="total-actual"
                    >
                      {money(totalActual)}
                    </span>
                  </span>
                  {hasBudget && (
                    <span role="cell" className="text-gray-500">
                      Actual vs. Budget{" "}
                      <span
                        className={`font-mono font-semibold tabular-nums ${totalActual > budgetRecorded ? "text-loss" : totalActual < budgetRecorded ? "text-gain" : "text-gray-600"}`}
                        data-testid="total-variance"
                      >
                        {/* Signed, so over and under read without the colour. */}
                        {totalActual > budgetRecorded ? "+" : ""}
                        {money(totalActual - budgetRecorded)}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </Dialog>
  )
}
