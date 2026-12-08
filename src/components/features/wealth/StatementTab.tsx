import React, { useRef, useState } from "react"
import useSwr, { useSWRConfig } from "swr"
import { useDropzone } from "react-dropzone"
import type {
  CategoryLabelsResponse,
  SpendSheetResponse,
  StatementProposal,
  StatementRecordResponse,
} from "types/independence"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { formatCurrency, formatDate } from "@utils/formatters"
import { IMAGE_TYPES } from "@components/features/brokers/statementImport/statementRows"
import {
  expenseCategoriesKey,
  isSpendKey,
  readStatement,
  recordStatement,
  spendSheetKey,
} from "@utils/api/client/independence"
import { statementRefusal } from "@lib/agent/statementRefusal"
import { readErrorMessage } from "@utils/api/readErrorMessage"
import { monthLabel, monthOf } from "@lib/independence/spendSummary"
import {
  compareMonth,
  comparisonTotal,
  type ReviewGroup,
  type StatementMonth,
  type StatementReview,
  statementCategories,
  statementGroups,
  statementMonths,
  statementRecord,
} from "@lib/independence/statementSpend"
import Spinner from "@components/ui/Spinner"
import Tooltip from "@components/ui/Tooltip"

/** react-dropzone's form of what the reader takes: a PDF, or an image of a page. */
const ACCEPTED: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  ...Object.fromEntries(IMAGE_TYPES.split(",").map((type) => [type, []])),
}

const NOT_PLACED = ""

const NO_REVIEW: StatementReview = { choices: {}, ignored: new Set() }

function money(n: number, currency: string, signed = false): string {
  const sign = n < 0 ? "-" : signed && n > 0 ? "+" : ""
  return `${sign}${currency} ${formatCurrency(Math.abs(n))}`
}

/** `2–4 Nov`: the days of a month the statement's lines cover. */
function days(month: StatementMonth): string {
  const day = (iso: string): number => Number(iso.slice(8, 10))
  const name = formatDate(month.firstDay, { month: "short" })
  const first = day(month.firstDay)
  const last = day(month.lastDay)
  return first === last ? `${first} ${name}` : `${first}–${last} ${name}`
}

/**
 * Read a card statement and set its spend against the log, month by month:
 * the spend typed for each category, the spend the statement read, and the
 * difference proposed. The lines are grouped by category for the user to
 * check and confirm: a merchant can be moved to another category, and a line
 * ignored (a fraudulent charge counts nowhere). Recording it sets each month's
 * spend in a category to its card total, each line counted once.
 */
export default function StatementTab(): React.ReactElement {
  const [file, setFile] = useState<File | null>(null)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [proposal, setProposal] = useState<StatementProposal | null>(null)
  const [review, setReview] = useState<StatementReview>(NO_REVIEW)
  /** Each confirmed group's signature, as it was when it was confirmed. */
  const [confirmed, setConfirmed] = useState<Record<string, string>>({})
  const [recording, setRecording] = useState(false)
  /** What recording this read did, or why it could not. */
  const [recorded, setRecorded] = useState<
    (StatementRecordResponse & { unrecordable: number }) | null
  >(null)
  const [recordError, setRecordError] = useState<string | null>(null)
  const { mutate } = useSWRConfig()
  /** A new file or a new read starts the review again. */
  const startReview = (next: StatementProposal | null): void => {
    setProposal(next)
    setReview(NO_REVIEW)
    setConfirmed({})
    setRecorded(null)
    setRecordError(null)
  }
  const abort = useRef<AbortController | null>(null)
  const { data: labelData, error: labelError } = useSwr<CategoryLabelsResponse>(
    expenseCategoriesKey,
    simpleFetcher(expenseCategoriesKey),
  )
  // This month's form lists every category the user spends in, the budget's own too.
  const formKey = spendSheetKey(monthOf(new Date()))
  const { data: form, error: formError } = useSwr<SpendSheetResponse>(
    formKey,
    simpleFetcher(formKey),
  )
  const categoryData =
    form && labelData ? statementCategories(form, labelData.data) : undefined
  const categoryError = labelError ?? formError
  const categories = categoryData ?? []
  // Read only with the user's categories: without them every line comes back
  // unplaced, and each read is a paid model call.
  const categoriesReady = categories.length > 0
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: ACCEPTED,
    multiple: false,
    disabled: reading,
    // A file of another type is passed on too: the reader says why it refuses it.
    onDrop: (accepted, rejected) => {
      setFile(accepted[0] ?? rejected[0]?.file ?? null)
      setError(null)
      // The last read belongs to the last file.
      startReview(null)
    },
  })

  const read = async (): Promise<void> => {
    if (!file) return
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setReading(true)
    setError(null)
    try {
      const res = await readStatement(file, categories, controller.signal)
      if (!res.ok) {
        setError(await statementRefusal(res))
        return
      }
      startReview((await res.json()) as StatementProposal)
    } catch {
      if (!controller.signal.aborted)
        setError("The statement could not be read. Try again.")
    } finally {
      setReading(false)
    }
  }

  // A read with a currency, against this month's form for the category ids.
  const recordable =
    proposal?.currency && form
      ? { proposal: { ...proposal, currency: proposal.currency }, form }
      : null
  const record = async (): Promise<void> => {
    if (!recordable) return
    const { proposal, form } = recordable
    const { request, unrecordable } = statementRecord(
      proposal,
      review,
      form.rows,
    )
    setRecording(true)
    setRecordError(null)
    try {
      const res = await recordStatement(request)
      if (!res.ok) {
        setRecordError(
          await readErrorMessage(res, "The statement could not be recorded"),
        )
        return
      }
      setRecorded({
        ...((await res.json()) as StatementRecordResponse),
        unrecordable,
      })
      // Each month the statement touched now holds its card spend.
      void mutate(isSpendKey)
    } catch {
      setRecordError("The statement could not be recorded. Try again.")
    } finally {
      setRecording(false)
    }
  }

  const currency = proposal?.currency ?? ""
  const categoryNames = categories.map((c) => c.name)
  const months = proposal ? statementMonths(proposal, review) : []
  const groups = proposal
    ? statementGroups(proposal, review, categoryNames)
    : []
  const choose = (merchantKey: string, category: string | null): void =>
    setReview((prev) => ({
      ...prev,
      choices: { ...prev.choices, [merchantKey]: category },
    }))
  const ignore = (id: string): void =>
    setReview((prev) => {
      const ignored = new Set(prev.ignored)
      if (ignored.has(id)) ignored.delete(id)
      else ignored.add(id)
      return { ...prev, ignored }
    })

  return (
    <div className="flex flex-col gap-4">
      <div
        {...getRootProps()}
        className={`flex cursor-pointer flex-col gap-1 rounded-lg border-2 border-dashed px-5 py-4 text-sm transition-colors ${
          isDragActive
            ? "border-independence-500 bg-independence-50"
            : "border-gray-300 bg-gray-50 hover:border-gray-400"
        } ${reading ? "cursor-not-allowed opacity-60" : ""}`}
      >
        <input {...getInputProps({ "aria-label": "Card statement" })} />
        <span className="font-medium text-gray-900">
          {file ? file.name : "Drop a card statement here, or click to choose"}
        </span>
        <span className="text-gray-600">
          A PDF of up to 12 pages, or an image of a page, up to 8 MB.
        </span>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void read()}
          disabled={!file || reading || !categoriesReady}
          className="rounded bg-independence-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-independence-700 disabled:opacity-50"
        >
          Read statement
        </button>
        {reading && <Spinner label="Reading…" />}
      </div>
      {categoryError !== undefined && categoryData === undefined && (
        <p role="alert" className="text-sm text-loss">
          Could not load your categories, so a statement cannot be read yet. Try
          again later.
        </p>
      )}
      {categoryData !== undefined && !categoriesReady && (
        <p className="text-sm text-gray-600">
          Add an expense category first: a statement&apos;s lines are placed in
          your categories.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-loss">
          {error}
        </p>
      )}
      {proposal && (
        <>
          <p className="text-sm text-gray-700">
            {[
              proposal.issuer,
              proposal.statementDate &&
                `statement of ${proposal.statementDate}`,
              `${proposal.cards.length} card${proposal.cards.length === 1 ? "" : "s"}`,
            ]
              .filter(Boolean)
              .join(" · ")}
            . Recording sets each month&apos;s spend in a category to its card
            total, in place of what was typed. A line is recorded once, with the
            category it has then.
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void record()}
              disabled={recording || recorded !== null || !recordable}
              className="rounded bg-independence-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-independence-700 disabled:opacity-50"
            >
              Record statement
            </button>
            {recording && <Spinner label="Recording…" />}
            {recorded && (
              <span role="status" className="text-sm text-gray-700">
                {recordedSummary(recorded)}
              </span>
            )}
          </div>
          {recordError && (
            <p role="alert" className="text-sm text-loss">
              {recordError}
            </p>
          )}
          {months.map((month) => (
            <MonthComparison
              key={month.month}
              month={month}
              currency={currency}
            />
          ))}
          <section aria-label="Transactions" className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-gray-900">
              Transactions
            </h3>
            <p className="text-xs text-gray-600">
              A category applies to every line from that merchant. Ignore a
              line, such as a charge you did not make, to leave it out.
            </p>
            {groups.map((group) => (
              <TransactionGroup
                key={group.key}
                group={group}
                currency={currency}
                categories={categoryNames}
                confirmed={confirmed[group.key] === group.signature}
                onConfirm={() =>
                  setConfirmed((prev) => ({
                    ...prev,
                    [group.key]: group.signature,
                  }))
                }
                onChoose={choose}
                onIgnore={ignore}
              />
            ))}
          </section>
        </>
      )}
    </div>
  )
}

/** `Recorded 3 lines, 2 recorded before; 1 without a date or amount left out.` */
function recordedSummary({
  recorded,
  skipped,
  unrecordable,
}: StatementRecordResponse & { unrecordable: number }): string {
  const lines = (n: number): string => `${n} line${n === 1 ? "" : "s"}`
  return [
    `Recorded ${lines(recorded)}`,
    skipped > 0 && `, ${skipped} recorded before`,
    unrecordable > 0 &&
      `; ${lines(unrecordable)} without a date or amount left out`,
    ".",
  ]
    .filter(Boolean)
    .join("")
}

/** One month of the statement against the month's spend form. */
function MonthComparison({
  month,
  currency,
}: {
  month: StatementMonth
  currency: string
}): React.ReactElement {
  const key = spendSheetKey(month.month)
  const { data: sheet, error } = useSwr<SpendSheetResponse>(
    key,
    simpleFetcher(key),
  )
  const title = monthLabel(month.month)
  const headingId = `statement-${month.month}`
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-1">
      <h3 id={headingId} className="text-sm font-semibold text-gray-900">
        {title}
      </h3>
      <p className="text-xs text-gray-600">Lines dated {days(month)}</p>
      <MonthBody
        month={month}
        sheet={sheet}
        failed={error !== undefined}
        currency={currency}
      />
      {month.unplaced !== 0 && (
        <p className="text-sm text-amber-700">
          Not placed: {money(month.unplaced, currency)}
        </p>
      )}
      {month.unread > 0 && (
        <p className="text-sm text-amber-700">
          {month.unread} line{month.unread === 1 ? "" : "s"} read without an
          amount: not counted.
        </p>
      )}
    </section>
  )
}

/** The month's comparison: loading, failed, in another currency, or the table. */
function MonthBody({
  month,
  sheet,
  failed,
  currency,
}: {
  month: StatementMonth
  sheet: SpendSheetResponse | undefined
  failed: boolean
  currency: string
}): React.ReactElement {
  if (!sheet && failed)
    return (
      <p className="text-sm text-loss">
        Could not load this month&apos;s spend.
      </p>
    )
  if (!sheet) return <Spinner label="Loading…" />
  const compared = compareMonth(month.read, sheet, currency)
  if (compared === null)
    return (
      <p className="text-sm text-gray-600">
        The statement is in {currency}, and this month&apos;s spend in{" "}
        {sheet.currency ?? "no currency yet"}: not compared.
      </p>
    )
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-xs text-gray-500">
          <th className="text-left font-normal">Category</th>
          <th className="text-right font-normal">Budget</th>
          <th className="text-right font-normal">Read</th>
          <th className="text-right font-normal">Difference</th>
        </tr>
      </thead>
      <tbody className="font-mono tabular-nums">
        {compared.map((c) => (
          <tr key={c.category} className="border-t border-gray-100">
            <td className="py-1 font-sans text-gray-900">{c.category}</td>
            <td className="py-1 text-right">
              {c.budget === null ? "—" : money(c.budget, currency)}
            </td>
            <td className="py-1 text-right">{money(c.read, currency)}</td>
            <td className={`py-1 text-right ${differenceColour(c.difference)}`}>
              <Tooltip text={`Typed ${money(c.typed, currency)}`}>
                <span>{money(c.difference, currency, true)}</span>
              </Tooltip>
            </td>
          </tr>
        ))}
      </tbody>
      <MonthTotal
        total={comparisonTotal(compared, sheet)}
        currency={currency}
      />
    </table>
  )
}

/** Spending more than typed is a loss to the plan; less, a gain. */
const differenceColour = (difference: number): string =>
  difference > 0 ? "text-loss" : difference < 0 ? "text-gain" : "text-gray-500"

/** The month's whole budget, and the spend read and difference over the categories read. */
function MonthTotal({
  total,
  currency,
}: {
  total: ReturnType<typeof comparisonTotal>
  currency: string
}): React.ReactElement {
  return (
    <tfoot className="font-mono font-semibold tabular-nums">
      <tr className="border-t border-gray-300">
        <td className="py-1 font-sans text-gray-900">Total</td>
        <td className="py-1 text-right">{money(total.budget, currency)}</td>
        <td className="py-1 text-right">{money(total.read, currency)}</td>
        <td className={`py-1 text-right ${differenceColour(total.difference)}`}>
          {money(total.difference, currency, true)}
        </td>
      </tr>
    </tfoot>
  )
}

/** `2 Nov`; "No date" for a line the reader could not date. */
function shortDate(iso: string | null): string {
  if (!iso) return "No date"
  return formatDate(iso, { day: "numeric", month: "short" })
}

/** One category's transactions, to be checked and confirmed; or the unplaced, or the ignored. */
function TransactionGroup({
  group,
  currency,
  categories,
  confirmed,
  onConfirm,
  onChoose,
  onIgnore,
}: {
  group: ReviewGroup
  currency: string
  categories: string[]
  confirmed: boolean
  onConfirm: () => void
  onChoose: (merchantKey: string, category: string | null) => void
  onIgnore: (id: string) => void
}): React.ReactElement {
  const unplaced = group.kind === "unplaced"
  const ignored = group.kind === "ignored"
  return (
    <details
      aria-label={group.label}
      open={unplaced}
      className={`rounded border ${unplaced ? "border-amber-300" : "border-gray-200"}`}
    >
      <summary className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm">
        <span className="font-medium text-gray-900">
          {group.label}
          <span className="font-normal text-gray-500">
            {" "}
            · {group.lines.length} line{group.lines.length === 1 ? "" : "s"}
          </span>
        </span>
        <span className="flex items-center gap-3">
          {confirmed && (
            <span className="text-xs text-gain">
              <i className="fas fa-check mr-1" aria-hidden="true" />
              Confirmed
            </span>
          )}
          <span
            className={`font-mono tabular-nums ${ignored ? "text-gray-500" : "text-gray-900"}`}
          >
            {money(group.total, currency)}
          </span>
        </span>
      </summary>
      <table className="w-full text-sm">
        <tbody>
          {group.lines.map((line) => {
            const label = `${line.description} of ${line.date ?? "no date"}`
            return (
              <tr
                key={line.id}
                className={`border-t border-gray-100 ${ignored ? "text-gray-400" : ""}`}
              >
                <td className="whitespace-nowrap px-3 py-1 text-xs text-gray-500">
                  {shortDate(line.date)}
                </td>
                <td className={`py-1 pr-2 ${ignored ? "line-through" : ""}`}>
                  {line.name}
                  <span className="block text-xs text-gray-500">
                    {[
                      line.name !== line.merchantKey && line.merchantKey,
                      line.lastFour && `card ${line.lastFour}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </td>
                <td
                  className={`py-1 pr-2 text-right font-mono tabular-nums ${ignored ? "line-through" : ""}`}
                >
                  {line.amount === null
                    ? "No amount"
                    : money(line.amount, currency)}
                </td>
                <td className="py-1 pr-2">
                  {!ignored && (
                    <select
                      aria-label={`Category for ${line.description}`}
                      value={group.category ?? NOT_PLACED}
                      onChange={(e) =>
                        onChoose(line.merchantKey, e.target.value || null)
                      }
                      className="rounded border border-gray-300 px-1 py-0.5 text-sm"
                    >
                      <option value={NOT_PLACED}>Not placed</option>
                      {categories.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  )}
                </td>
                <td className="py-1 pr-3 text-xs">
                  <label className="flex items-center gap-1 text-gray-600">
                    <input
                      type="checkbox"
                      checked={ignored}
                      onChange={() => onIgnore(line.id)}
                      aria-label={`Ignore ${label}`}
                    />
                    Ignore
                  </label>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {group.kind === "category" && !confirmed && (
        <div className="flex justify-end px-3 py-2">
          <button
            type="button"
            onClick={onConfirm}
            aria-label={`Confirm ${group.label}`}
            className="rounded border border-independence-500 px-2 py-0.5 text-xs font-medium text-independence-700 hover:bg-independence-50"
          >
            Confirm
          </button>
        </div>
      )}
    </details>
  )
}
