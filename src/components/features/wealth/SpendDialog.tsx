import React, { useState } from "react"
import useSwr from "swr"
import Dialog from "@components/ui/Dialog"
import MathInput from "@components/ui/MathInput"
import Spinner from "@components/ui/Spinner"
import Alert from "@components/ui/Alert"
import type {
  SpendAccountRef,
  SpendEntry,
  SpendSheetResponse,
  SpendSheetRow,
} from "types/independence"
import { saveSpend, spendSheetKey } from "@utils/api/client/independence"
import { simpleFetcher } from "@utils/api/fetchHelper"
import {
  formatSpendMoney,
  monthLabel,
  monthOf,
  monthStart,
} from "@lib/independence/spendSummary"
import type { SpendAccount } from "@components/features/wealth/useSpendLog"
import { useAccountPortfolios } from "@components/features/wealth/useAccountPortfolios"
import dynamic from "next/dynamic"
import ChartPlaceholder from "@components/ui/ChartPlaceholder"

const SpendHistoryChart = dynamic(
  () => import("@components/features/wealth/SpendHistoryChart"),
  { ssr: false, loading: () => <ChartPlaceholder heightClass="h-64" /> },
)

interface SpendDialogProps {
  /** The plan's monthly budget by category, charted on the History tab. */
  budgets: Record<string, number>
  /** Spend already recorded, any months: the History tab. */
  entries: SpendEntry[]
  /** The currency spend is recorded in, when svc-retire's sheet has none. */
  currency: string
  currencySymbol: string
  /** `YYYY-MM` to open on. */
  initialMonth: string
  /** `YYYY-MM`, oldest first: the months the History tab charts. */
  historyMonths: string[]
  /** The History tab's budget currency; a budget in another currency is not charted. */
  planCurrency: string | null
  /** Bank accounts the month's actual total may be debited from. */
  accounts: SpendAccount[]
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
 * The account a month opens on: the one it was debited from, else the one
 * chosen earlier in this dialog, else the one the user last saved with
 * (svc-retire remembers it, "no account" included).
 */
function defaultAccount(
  monthDebit: SpendAccountRef | null,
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
 * Record a month's actual spend by category, set against the budget of the
 * plan phase covering today when there is one. svc-retire builds each month's
 * sheet: its categories, budgets, opening actuals (recorded, estimated, or the
 * budget for a month with nothing yet) and the account to debit. One number
 * per category per month, not a transaction log. The History tab charts the
 * recorded months. The log is the user's actual outgoings, not a plan's.
 */
export default function SpendDialog(
  props: SpendDialogProps,
): React.ReactElement {
  const [month, setMonth] = useState(props.initialMonth)
  const [tab, setTab] = useState<SpendTab>("month")
  // The account picked in this dialog carries to the other months it visits.
  const [chosenAccount, setChosenAccount] = useState<string | null>(null)
  // Keyed by month so each month starts from its own sheet.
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

type MonthFormProps = SpendDialogProps & {
  month: string
  onMonthChange: (delta: number) => void
  chosenAccount: string | null
  onAccountChosen: (accountId: string) => void
  tab: SpendTab
  onTabChange: (tab: SpendTab) => void
}

/** The dialog title, with the month and its arrows on the Month tab. */
function MonthTitle({
  month,
  tab,
  onMonthChange,
}: Pick<
  MonthFormProps,
  "month" | "tab" | "onMonthChange"
>): React.ReactElement {
  return (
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
            <i className="fas fa-chevron-right text-sm" aria-hidden="true" />
          </button>
        </span>
      )}
    </span>
  )
}

/**
 * Loads the month's sheet, then opens the form on it. A cached sheet is
 * refetched before the form opens, so a month never starts from stale figures.
 */
function SpendMonthForm(props: MonthFormProps): React.ReactElement {
  const key = spendSheetKey(props.month)
  const { data, error, isValidating } = useSwr<SpendSheetResponse>(
    key,
    simpleFetcher(key),
    { revalidateOnFocus: false, revalidateOnReconnect: false },
  )
  if (data && !isValidating) return <SpendSheetForm {...props} sheet={data} />
  return (
    <Dialog
      title={
        <MonthTitle
          month={props.month}
          tab="month"
          onMonthChange={props.onMonthChange}
        />
      }
      onClose={props.onClose}
      footer={<Dialog.CancelButton onClick={props.onClose} label="Close" />}
    >
      {error ? (
        <Alert variant="error">
          Could not load spend for {monthLabel(props.month)}. Try again later.
        </Alert>
      ) : (
        <Spinner label="Loading…" />
      )}
    </Dialog>
  )
}

function SpendSheetForm({
  sheet: loaded,
  budgets: planBudgets,
  entries,
  currency: logCurrency,
  currencySymbol,
  month,
  onMonthChange,
  historyMonths,
  planCurrency,
  accounts,
  chosenAccount,
  onAccountChosen,
  tab,
  onTabChange,
  onClose,
  onSaved,
}: MonthFormProps & { sheet: SpendSheetResponse }): React.ReactElement {
  // The form keeps the sheet it opened on; a later refetch must not reshape it.
  const [sheet] = useState(loaded)
  const categories = sheet.rows
  const currency = sheet.currency ?? logCurrency
  // svc-retire leaves every budget null when the plan's currency differs.
  const otherCurrency =
    sheet.budgetCurrency !== null && sheet.budgetCurrency !== currency
  // The History tab charts the primary plan's budget, in its own currency.
  const historyBudgets =
    planCurrency !== null && planCurrency !== logCurrency ? {} : planBudgets
  const [rows, setRows] = useState<Record<string, RowValues>>(() =>
    Object.fromEntries(
      sheet.rows.map((r) => [r.categoryLabelId, { actual: r.actual }]),
    ),
  )
  const estimated = sheet.rows.some((r) => r.estimated)
  const [saving, setSaving] = useState(false)
  const monthDebit = sheet.debit
  const rememberedAccount = sheet.account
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
  const hasBudget = categories.some((c) => c.budget != null)
  const sum = (pick: (r: RowValues) => number | null): number =>
    Object.values(rows).reduce((t, r) => t + (pick(r) ?? 0), 0)
  const totalBudget = categories.reduce((t, c) => t + (c.budget ?? 0), 0)
  const totalActual = sum((r) => r.actual)
  // A blank category is unrecorded, not unspent: compare only what is filled in.
  const budgetRecorded = categories.reduce(
    (t, c) =>
      t + (rows[c.categoryLabelId].actual != null ? (c.budget ?? 0) : 0),
    0,
  )

  const setActual = (id: string, actual: number): void =>
    setRows((prev) => ({ ...prev, [id]: { ...prev[id], actual } }))

  const columns = categories.length > SINGLE_COLUMN_MAX ? 2 : 1
  const perColumn = Math.ceil(categories.length / columns)
  const columnGroups = Array.from({ length: columns }, (_, i) =>
    categories.slice(i * perColumn, (i + 1) * perColumn),
  )

  const categoryRow = (b: SpendSheetRow): React.ReactElement => {
    const budget = b.budget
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
        <MonthTitle month={month} tab={tab} onMonthChange={onMonthChange} />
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
            budgets={historyBudgets}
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
                plan&apos;s {sheet.budgetCurrency} budget.
              </p>
            )}
            {categories.length === 0 && (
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
