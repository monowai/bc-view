import React, { useState } from "react"
import useSwr from "swr"
import Dialog from "@components/ui/Dialog"
import MathInput from "@components/ui/MathInput"
import Spinner from "@components/ui/Spinner"
import type {
  SpendAccountRef,
  SpendMonthSummary,
  SpendSheetResponse,
  SpendSheetRow,
} from "types/independence"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { saveSpend, spendSheetKey } from "@utils/api/client/independence"
import {
  formatSpendMoney,
  monthLabel,
  monthOf,
  monthStart,
} from "@lib/independence/spendSummary"
import type { SpendAccount } from "@components/features/wealth/useSpendLog"
import SpendAccountStep from "@components/features/wealth/SpendAccountStep"
import StatementTab from "@components/features/wealth/StatementTab"
import CardLinesButton from "@components/features/wealth/CardLinesButton"
import CardLinesDialog from "@components/features/wealth/CardLinesDialog"
import type { Portfolio } from "types/beancounter"
import { portfoliosKey } from "@utils/api/client/portfolios"
import dynamic from "next/dynamic"
import ChartPlaceholder from "@components/ui/ChartPlaceholder"
import Tooltip from "@components/ui/Tooltip"
import TabBar, { type TabItem } from "@components/ui/TabBar"
import { signClass } from "@utils/formatters"
import type { StatementRef } from "@lib/home/homeState"

const SpendHistoryChart = dynamic(
  () => import("@components/features/wealth/SpendHistoryChart"),
  { ssr: false, loading: () => <ChartPlaceholder heightClass="h-64" /> },
)

interface SpendDialogProps {
  /** `YYYY-MM` to open on. */
  initialMonth: string
  /** svc-retire's recorded months: what the History tab charts. */
  sheets: SpendMonthSummary[]
  /** `YYYY-MM`, oldest first: the months the History tab charts. */
  historyMonths: string[]
  /** Bank accounts the month's actual total may be debited from. */
  accounts: SpendAccount[]
  onClose: () => void
  onSaved: () => void
  /** The view to open on; the month's form when not given. */
  initialTab?: SpendTab
  /** A recorded statement the Statement view opens on the review of. */
  initialStatement?: StatementRef
}

interface RowValues {
  /** Manual spend: entered by hand, not on a card (such as cash); the bank withdrawal. */
  actual: number | null
  /** `YYYY-MM-DD`: withdrawn on its own that day; null with the rest. */
  paidOn: string | null
}

const DAY_CLS =
  "w-16 rounded border border-gray-300 px-1 py-0.5 text-right font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-independence-500"

const INPUT_CLS =
  "w-28 rounded border border-gray-300 px-2 py-0.5 text-right font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-independence-500"

const TITLE = "Monthly Spend"

const PAID_ON_HELP =
  "Choose a day for an expense that leaves your account on a set date, such as rent: it is withdrawn on its own on that day. Leave it at — to pay it with the rest."

/** How saving a month moves money, for the curious; closed until asked. */
const HOW_IT_WORKS = [
  "Manual is spend on no imported statement, such as cash. Only you enter it. Saving records it and withdraws it from the account shown above.",
  "Statements is what your imported card and bank statements hold for the month; saving does not withdraw it again. Difference is what is left of the budget after both; hover over it for the total. With no budget the column is the total.",
  "Rows with no day are paid together as one withdrawal, dated the last day of the month, or today while the month is still running.",
  "A row with a day is withdrawn on its own that day. It is recorded as settled even when the day is still to come this month, and your cash balance drops on that day.",
  "A new month starts each row on the day its budget falls due, set in your work plan's Expenses, otherwise on the day it was last paid on its own. Set it to — to pay it with the rest.",
  "A day can be chosen once the row has an amount.",
  "Saving again replaces the month's withdrawals: change an amount or a day and they are rewritten to match.",
]

function shiftMonth(month: string, delta: number): string {
  return monthOf(monthStart(month, delta))
}

/** The days of `YYYY-MM`, 1 to its last. */
function daysOf(month: string): number[] {
  const [year, mm] = month.split("-").map(Number)
  const last = new Date(Date.UTC(year, mm, 0)).getUTCDate()
  return Array.from({ length: last }, (_, i) => i + 1)
}

/** The day of month of a `YYYY-MM-DD` date, as the day select holds it. */
const dayOf = (date: string | null): string =>
  date ? String(Number(date.split("-")[2])) : ""

/** The month's figures are all svc-retire's estimates, none recorded by the user. */
function isEstimatedMonth(rows: SpendSheetRow[]): boolean {
  const actuals = rows.filter((r) => r.actual != null)
  return actuals.length > 0 && actuals.every((r) => r.estimated)
}

const NO_CURRENCY =
  "Could not tell which currency to record your spend in. Try again later."

/**
 * The account a month debits: the one changed to for it in this dialog, else
 * the one it was already debited from, else the user's spend account.
 */
function debitAccount(
  changed: SpendAccountRef | null,
  sheet: SpendSheetResponse,
): SpendAccountRef | null {
  if (changed) return changed
  if (sheet.debit) {
    return {
      portfolioId: sheet.debit.portfolioId,
      cashAssetId: sheet.debit.cashAssetId,
    }
  }
  return sheet.account
}

/** Every row of the month's table shares one grid, so its figures line up in columns. */
const ROW_CLS = "grid items-center gap-x-3 px-3"

/**
 * The table's columns: category, budget, copy button, manual input, then card total when
 * any category has one, the budget left (its total in a tooltip), and the day paid on.
 */
function gridColumns(hasCard: boolean): string {
  // Fixed widths: each row is its own grid, so only fixed tracks line up across rows.
  return [
    "minmax(7rem,1fr)",
    "6.5rem",
    "1.75rem",
    "7rem",
    hasCard && "6.5rem",
    "6.5rem",
    "5.25rem",
  ]
    .filter(Boolean)
    .join(" ")
}

export type SpendTab = "month" | "history" | "statement"

const SPEND_TABS: readonly TabItem<SpendTab>[] = [
  { id: "month", label: "Month", icon: "fa-calendar-days" },
  { id: "statement", label: "Statement", icon: "fa-file-invoice" },
  { id: "history", label: "History", icon: "fa-chart-column" },
]

/**
 * Record a month's actual spend by category, set against the budget of the
 * plan phase the user is in when there is one. Each month is svc-retire's
 * sheet: its rows, budgets and opening figures (what was recorded or
 * estimated; a month with nothing yet starts at the budget, so the user only
 * changes what differs). With no budget every row is entered from blank.
 * One number per category per month, not a transaction log. The History tab
 * charts the recorded months; the Statement tab reads a card statement against
 * them. The log is the user's actual outgoings, not a plan's.
 */
export default function SpendDialog(
  props: SpendDialogProps,
): React.ReactElement {
  const [month, setMonth] = useState(props.initialMonth)
  const [tab, setTab] = useState<SpendTab>(props.initialTab ?? "month")
  // Opened once: the Statement view is mounted again each time it is returned to.
  const [statementToOpen, setStatementToOpen] = useState(props.initialStatement)
  // An account changed to here debits the month it was changed on; other
  // months follow the user's spend account, or their own debit.
  const [changed, setChanged] = useState<{
    month: string
    account: SpendAccountRef
  } | null>(null)
  const [changing, setChanging] = useState(false)
  const key = spendSheetKey(month)
  const { data: sheet, error } = useSwr<SpendSheetResponse>(
    key,
    simpleFetcher(key),
  )
  const { data: portfolioData } = useSwr<{ data: Portfolio[] }>(
    portfoliosKey,
    simpleFetcher(portfoliosKey),
  )
  // A save replaces the whole month, so no form opens until the month's sheet
  // has loaded: one over a sheet that failed would wipe what is recorded. A
  // failed refresh keeps the sheet already loaded, and the edits made over it.
  if (!sheet) {
    return (
      <Dialog title={TITLE} onClose={props.onClose}>
        {error === undefined ? (
          <Spinner label="Loading…" />
        ) : (
          <p className="text-sm text-loss">
            Could not load your spend. Try again later.
          </p>
        )}
      </Dialog>
    )
  }
  const debit = debitAccount(
    changed?.month === month ? changed.account : null,
    sheet,
  )
  // A saved account in another currency is refused on every debit: the user
  // chooses again, as if none were saved.
  const savedCurrency = props.accounts.find(
    (a) => a.id === sheet.account?.cashAssetId,
  )?.currency
  const noAccount =
    sheet.account === null ||
    (savedCurrency !== undefined && savedCurrency !== sheet.currency)
  // No expense is recorded until the user says which account it comes from.
  const accountStep =
    sheet.currency !== null && (noAccount || changing) ? (
      <SpendAccountStep
        accounts={props.accounts}
        currency={sheet.currency ?? ""}
        current={debit}
        onBack={noAccount ? undefined : () => setChanging(false)}
        onChosen={(account) => {
          setChanged({ month, account })
          setChanging(false)
        }}
      />
    ) : null
  // Keyed by month and its categories: each month starts from its own sheet,
  // and a sheet that comes back with other categories rebuilds the form
  // rather than leave rows the form holds no figure for.
  const formKey = `${month}:${sheet.rows.map((r) => r.categoryLabelId).join(",")}`
  return (
    <SpendMonthForm
      key={formKey}
      {...props}
      sheet={sheet}
      month={month}
      debit={debit}
      accountStep={accountStep}
      portfolios={portfolioData?.data ?? []}
      onChangeAccount={() => setChanging(true)}
      onMonthChange={(delta) => {
        // A Change left open belongs to the month it was opened on.
        setChanging(false)
        setMonth(shiftMonth(month, delta))
      }}
      tab={tab}
      onTabChange={setTab}
      initialStatement={statementToOpen}
      onStatementOpened={() => setStatementToOpen(undefined)}
    />
  )
}

function SpendMonthForm({
  sheet,
  sheets,
  month,
  onMonthChange,
  historyMonths,
  accounts,
  debit,
  accountStep,
  portfolios,
  onChangeAccount,
  tab,
  onTabChange,
  initialStatement,
  onStatementOpened,
  onClose,
  onSaved,
}: SpendDialogProps & {
  sheet: SpendSheetResponse
  month: string
  onMonthChange: (delta: number) => void
  debit: SpendAccountRef | null
  /** Asks for the account in place of the entry grid; the History tab stays open. */
  accountStep: React.ReactNode
  portfolios: Portfolio[]
  onChangeAccount: () => void
  tab: SpendTab
  onTabChange: (tab: SpendTab) => void
  onStatementOpened: () => void
}): React.ReactElement {
  const categories = sheet.rows
  const currency = sheet.currency ?? ""
  // Several currencies share "$"; the code says which one.
  const currencySymbol = `${currency} `
  // svc-retire leaves every budget null when the plan's currency differs.
  const otherCurrency =
    sheet.budgetCurrency !== null && sheet.budgetCurrency !== sheet.currency
  // svc-retire names a currency with or without a plan; none means it could not tell.
  const noCurrency = sheet.currency === null
  /** The footer's place beside Close for the statement review's Record button. */
  const [statementActions, setStatementActions] = useState<HTMLElement | null>(
    null,
  )
  const [rows, setRows] = useState<Record<string, RowValues>>(() =>
    Object.fromEntries(
      categories.map((r) => [
        r.categoryLabelId,
        // A carded bucket starts at its manual figure: its card total is added, not edited.
        {
          actual: r.cardTotal !== null ? r.typed : r.actual,
          paidOn: r.paidOn ?? null,
        },
      ]),
    ),
  )
  // What is left to fill in leads: no manual amount, then an amount with no day, then
  // those paid on a day. Fixed when the month opens, so a row never moves while typed in.
  const [ordered] = useState(() => {
    const rank = (r: SpendSheetRow): number => {
      const { actual, paidOn } = rows[r.categoryLabelId]
      return actual == null ? 0 : paidOn == null ? 1 : 2
    }
    return [...categories].sort((a, b) => rank(a) - rank(b))
  })
  const estimated = isEstimatedMonth(categories)
  const [saving, setSaving] = useState(false)
  const accountName =
    accounts.find((a) => a.id === debit?.cashAssetId)?.name ?? "your account"
  const portfolioCode = portfolios.find(
    (p) => p.id === debit?.portfolioId,
  )?.code
  const [error, setError] = useState<string | null>(null)
  /** The rows as last saved: the dialog stays open, saying so until they change. */
  const [savedRows, setSavedRows] = useState<Record<string, RowValues> | null>(
    null,
  )
  /** The category whose statement lines are open over the form. */
  const [cardLines, setCardLines] = useState<SpendSheetRow | null>(null)

  const money = (n: number): string => formatSpendMoney(n, currencySymbol)
  /** An amount, or a dash when there is none. */
  const moneyOrDash = (n: number | null | undefined): string =>
    n == null ? "—" : money(n)
  const hasBudget = categories.some((c) => c.budget != null)
  /** A bucket's spend as it would save: its manual figure plus its card total. */
  const actualOf = (c: SpendSheetRow): number | null => {
    const manual = rows[c.categoryLabelId].actual
    return manual === null && c.cardTotal === null
      ? null
      : (manual ?? 0) + (c.cardTotal ?? 0)
  }
  const totalBudget = categories.reduce((t, c) => t + (c.budget ?? 0), 0)
  const totalActual = categories.reduce((t, c) => t + (actualOf(c) ?? 0), 0)
  // A blank category is unrecorded, not unspent: compare only what is filled in.
  const budgetRecorded = categories.reduce(
    (t, c) => t + (actualOf(c) != null ? (c.budget ?? 0) : 0),
    0,
  )

  const setActual = (id: string, actual: number | null): void =>
    setRows((prev) => ({ ...prev, [id]: { ...prev[id], actual } }))
  const setPaidOn = (id: string, day: string): void =>
    setRows((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        paidOn: day ? `${month}-${day.padStart(2, "0")}` : null,
      },
    }))
  const days = daysOf(month)

  const hasCard = categories.some((c) => c.cardTotal !== null)
  const grid = { gridTemplateColumns: gridColumns(hasCard) }
  const totalManual = categories.reduce(
    (t, c) => t + (rows[c.categoryLabelId].actual ?? 0),
    0,
  )
  const totalCard = categories.reduce((t, c) => t + (c.cardTotal ?? 0), 0)
  /**
   * What is left of a budget, over it reading as a loss, with the total in the tooltip. Spend with no
   * budget is all over, so that the column adds up; a month with no budget at all shows its totals.
   */
  const difference = (
    spent: number | null,
    budget: number | null,
  ): { text: string; colour: string; title?: string } => {
    if (spent === null)
      return { text: moneyOrDash(null), colour: "text-gray-300" }
    if (!hasBudget) return { text: money(spent), colour: "text-gray-900" }
    const left = (budget ?? 0) - spent
    return {
      text: money(left),
      colour: signClass(left),
      title: `Total ${money(spent)}`,
    }
  }
  const monthDifference = difference(totalActual, budgetRecorded)
  // The budget shown is every row's, so say when only some are compared.
  const monthTitle =
    hasBudget && budgetRecorded !== totalBudget
      ? `${monthDifference.title}, against ${money(budgetRecorded)} budgeted for the rows filled in`
      : monthDifference.title

  const categoryRow = (b: SpendSheetRow): React.ReactElement => {
    const budget = b.budget
    const actual = rows[b.categoryLabelId].actual
    const left = difference(actualOf(b), budget)
    return (
      <div
        key={b.categoryLabelId}
        role="row"
        style={grid}
        className={`${ROW_CLS} border-b border-gray-100 py-1.5`}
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
            aria-label={`${b.categoryName} manual`}
            className={INPUT_CLS}
            value={actual ?? ""}
            onChange={(n) => setActual(b.categoryLabelId, n ?? null)}
          />
        </span>
        {hasCard && (
          <span
            role="cell"
            data-testid={`card-${b.categoryLabelId}`}
            title="On imported statements so far: added to what you enter by hand"
            className="whitespace-nowrap text-right font-mono tabular-nums text-gray-600"
          >
            {b.cardTotal === null ? (
              <span className="text-gray-300">—</span>
            ) : (
              <CardLinesButton
                label={`Statement lines for ${b.categoryName}`}
                onClick={() => setCardLines(b)}
              >
                <i
                  className="fas fa-file-lines mr-1.5 text-xs text-gray-400"
                  aria-hidden="true"
                />
                {money(b.cardTotal)}
              </CardLinesButton>
            )}
          </span>
        )}
        <span
          role="cell"
          data-testid={`difference-${b.categoryLabelId}`}
          title={left.title}
          className={`text-right font-mono font-semibold tabular-nums ${left.colour}`}
        >
          {left.text}
        </span>
        <span role="cell" className="text-right">
          <select
            aria-label={`${b.categoryName} paid on`}
            title="Withdrawn on its own on this day"
            disabled={actual == null}
            className={`${DAY_CLS} disabled:bg-gray-50 disabled:text-gray-300`}
            value={dayOf(rows[b.categoryLabelId].paidOn)}
            onChange={(e) => setPaidOn(b.categoryLabelId, e.target.value)}
          >
            <option value="">—</option>
            {days.map((d) => (
              <option key={d} value={String(d)}>
                {d}
              </option>
            ))}
          </select>
        </span>
      </div>
    )
  }

  const save = async (): Promise<void> => {
    const sent = rows
    setSaving(true)
    setError(null)
    const request = {
      currency,
      // A blank bucket keeps only its card total, if it has one.
      entries: categories
        .map((c) => ({
          categoryLabelId: c.categoryLabelId,
          categoryName: c.categoryName,
          actual: rows[c.categoryLabelId].actual,
          paidOn: rows[c.categoryLabelId].paidOn,
        }))
        .filter((e) => e.actual != null),
      debit,
    }
    const failed = `Could not save spend for ${monthLabel(month)}`
    try {
      const res = await saveSpend(month, request)
      if (res.ok) {
        setSavedRows(sent)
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
      maxWidth="4xl"
      scrollable
      footer={
        <>
          <Dialog.CancelButton onClick={onClose} label="Close" />
          {tab === "statement" && (
            <span ref={setStatementActions} className="contents" />
          )}
          {tab === "month" && !accountStep && (
            <Dialog.SubmitButton
              onClick={save}
              label="Save"
              loadingLabel="Saving…"
              isSubmitting={saving}
              disabled={noCurrency}
              variant="green"
            />
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-gray-200 pb-3">
          <TabBar
            label="Monthly spend views"
            tabs={SPEND_TABS}
            active={tab}
            onChange={onTabChange}
          />
          {debit && !noCurrency && !accountStep && tab !== "statement" && (
            <div className="flex items-center gap-2 text-sm text-gray-700">
              <span>
                From {accountName}
                {portfolioCode && ` · ${portfolioCode}`}
              </span>
              <button
                type="button"
                onClick={onChangeAccount}
                className="rounded px-1 text-independence-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-independence-500"
              >
                Change
              </button>
            </div>
          )}
        </div>
        {tab === "history" ? (
          <SpendHistoryChart
            sheets={sheets}
            months={historyMonths}
            currencySymbol={currencySymbol}
          />
        ) : tab === "statement" ? (
          <StatementTab
            accounts={accounts}
            initialStatement={initialStatement}
            onInitialStatementOpened={onStatementOpened}
            actionSlot={statementActions}
          />
        ) : accountStep ? (
          accountStep
        ) : noCurrency ? (
          <p className="text-sm text-gray-600">{NO_CURRENCY}</p>
        ) : (
          <>
            <Dialog.ErrorAlert message={error} />
            <Dialog.SuccessAlert
              message={savedRows === rows ? `Saved ${monthLabel(month)}` : null}
            />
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
            <div className="overflow-x-auto">
              <div
                role="table"
                aria-label="Spend by category"
                className="min-w-max text-sm"
              >
                <div role="rowgroup">
                  <div
                    role="row"
                    style={grid}
                    className={`${ROW_CLS} bg-gray-50 py-1.5 text-xs font-medium uppercase text-gray-500`}
                  >
                    <span role="columnheader">Category</span>
                    <span role="columnheader" className="text-right">
                      Budget
                    </span>
                    <span role="columnheader">
                      <span className="sr-only">Copy budget</span>
                    </span>
                    <span role="columnheader" className="text-right">
                      Manual
                    </span>
                    {hasCard && (
                      <span role="columnheader" className="text-right">
                        Statements
                      </span>
                    )}
                    <span role="columnheader" className="text-right">
                      {hasBudget ? "Difference" : "Total"}
                    </span>
                    <span
                      role="columnheader"
                      className="whitespace-nowrap text-right"
                    >
                      <Tooltip text={PAID_ON_HELP} position="below">
                        Paid on
                      </Tooltip>
                    </span>
                  </div>
                  {ordered.map(categoryRow)}
                </div>
                <div role="rowgroup">
                  <div
                    role="row"
                    style={grid}
                    className={`${ROW_CLS} border-t-2 border-gray-200 bg-gray-50 py-2 font-semibold`}
                  >
                    <span role="rowheader" className="text-gray-900">
                      Total
                    </span>
                    <span
                      role="cell"
                      className="text-right font-mono tabular-nums text-gray-900"
                    >
                      {moneyOrDash(hasBudget ? totalBudget : null)}
                    </span>
                    <span role="cell" />
                    <span
                      role="cell"
                      className="pr-2 text-right font-mono tabular-nums text-gray-900"
                    >
                      {money(totalManual)}
                    </span>
                    {hasCard && (
                      <span
                        role="cell"
                        className="text-right font-mono tabular-nums text-gray-900"
                      >
                        {money(totalCard)}
                      </span>
                    )}
                    <span
                      role="cell"
                      title={monthTitle}
                      className={`text-right font-mono tabular-nums ${monthDifference.colour}`}
                      data-testid="difference-month"
                    >
                      {monthDifference.text}
                    </span>
                    <span role="cell" />
                  </div>
                </div>
              </div>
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
          </>
        )}
      </div>
      {cardLines && (
        <CardLinesDialog
          month={month}
          category={cardLines}
          money={money}
          onClose={() => setCardLines(null)}
        />
      )}
    </Dialog>
  )
}
