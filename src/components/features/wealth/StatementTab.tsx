import React, { useRef, useState } from "react"
import useSwr from "swr"
import { useDropzone } from "react-dropzone"
import type {
  CategoryLabelsResponse,
  SpendSheetResponse,
  StatementProposal,
} from "types/independence"
import { simpleFetcher } from "@utils/api/fetchHelper"
import {
  expenseCategoriesKey,
  readStatement,
  spendSheetKey,
} from "@utils/api/client/independence"
import { statementRefusal } from "@lib/agent/statementRefusal"
import { monthLabel } from "@lib/independence/spendSummary"
import {
  compareMonth,
  comparisonTotal,
  type ReviewGroup,
  type StatementMonth,
  type StatementReview,
  statementGroups,
  statementMonths,
} from "@lib/independence/statementSpend"
import Spinner from "@components/ui/Spinner"
import Tooltip from "@components/ui/Tooltip"

/** react-dropzone's form of what the reader takes: a PDF, or an image of a page. */
const ACCEPTED: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  "image/png": [],
  "image/jpeg": [],
  "image/webp": [],
  "image/gif": [],
}

const NOT_PLACED = ""

const NO_REVIEW: StatementReview = { choices: {}, ignored: new Set() }

function money(n: number, currency: string, signed = false): string {
  const sign = n < 0 ? "-" : signed && n > 0 ? "+" : ""
  const amount = Math.abs(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return `${sign}${currency} ${amount}`
}

/** `2–4 Nov`: the days of a month the statement's lines cover. */
function days(month: StatementMonth): string {
  const day = (iso: string): number => Number(iso.slice(8, 10))
  const name = new Date(`${month.firstDay}T00:00:00Z`).toLocaleString("en-US", {
    month: "short",
    timeZone: "UTC",
  })
  const first = day(month.firstDay)
  const last = day(month.lastDay)
  return first === last ? `${first} ${name}` : `${first}–${last} ${name}`
}

/**
 * Read a card statement and set its spend against the log, month by month:
 * the spend typed for each category, the spend the statement read, and the
 * difference proposed. The lines are grouped by category for the user to
 * check and confirm: a merchant can be moved to another category, and a line
 * ignored (a fraudulent charge counts nowhere). Review only: nothing is saved until svc-retire records statements.
 */
export default function StatementTab(): React.ReactElement {
  const [file, setFile] = useState<File | null>(null)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [proposal, setProposal] = useState<StatementProposal | null>(null)
  const [review, setReview] = useState<StatementReview>(NO_REVIEW)
  /** Each confirmed group's line ids, as they were when it was confirmed. */
  const [confirmed, setConfirmed] = useState<Record<string, string>>({})
  const abort = useRef<AbortController | null>(null)
  const { data: categoryData, error: categoryError } =
    useSwr<CategoryLabelsResponse>(
      expenseCategoriesKey,
      simpleFetcher(expenseCategoriesKey),
    )
  const categories = categoryData?.data ?? []
  // Read only with the user's categories: without them every line comes back unplaced.
  const categoriesReady = categoryData !== undefined
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: ACCEPTED,
    multiple: false,
    disabled: reading,
    // A file of another type is passed on too: the reader says why it refuses it.
    onDrop: (accepted, rejected) => {
      setFile(accepted[0] ?? rejected[0]?.file ?? null)
      setError(null)
      // The last read belongs to the last file.
      setProposal(null)
      setReview(NO_REVIEW)
      setConfirmed({})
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
      const res = await readStatement(
        file,
        categories.map(({ name, description }) =>
          description ? { name, description } : { name },
        ),
        controller.signal,
      )
      if (!res.ok) {
        setError(await statementRefusal(res))
        return
      }
      setProposal((await res.json()) as StatementProposal)
      setReview(NO_REVIEW)
      setConfirmed({})
    } catch {
      if (!controller.signal.aborted)
        setError("The statement could not be read. Try again.")
    } finally {
      setReading(false)
    }
  }

  const currency = proposal?.currency ?? ""
  const months = proposal ? statementMonths(proposal, review) : []
  const groups = proposal
    ? statementGroups(
        proposal,
        review,
        categories.map((c) => c.name),
      )
    : []
  const choose = (merchantKey: string, category: string | null): void =>
    setReview({
      ...review,
      choices: { ...review.choices, [merchantKey]: category },
    })
  const ignore = (id: string): void => {
    const ignored = new Set(review.ignored)
    if (!ignored.delete(id)) ignored.add(id)
    setReview({ ...review, ignored })
  }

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
      {categoryError !== undefined && !categoriesReady && (
        <p role="alert" className="text-sm text-loss">
          Could not load your categories, so a statement cannot be read yet. Try
          again later.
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
            . Nothing is saved: recording a statement&apos;s spend comes next.
          </p>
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
                categories={categories.map((c) => c.name)}
                confirmed={confirmed[group.key] === signature(group)}
                onConfirm={() =>
                  setConfirmed({ ...confirmed, [group.key]: signature(group) })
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
  const compared = sheet ? compareMonth(month.read, sheet, currency) : null
  const title = monthLabel(month.month)
  const headingId = `statement-${month.month}`
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-1">
      <h3 id={headingId} className="text-sm font-semibold text-gray-900">
        {title}
      </h3>
      <p className="text-xs text-gray-600">Lines dated {days(month)}</p>
      {!sheet ? (
        error === undefined ? (
          <Spinner label="Loading…" />
        ) : (
          <p className="text-sm text-loss">
            Could not load this month&apos;s spend.
          </p>
        )
      ) : compared === null ? (
        <p className="text-sm text-gray-600">
          The statement is in {currency}, and this month&apos;s spend in{" "}
          {sheet.currency ?? "no currency yet"}: not compared.
        </p>
      ) : (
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
                <td
                  className={`py-1 text-right ${differenceColour(c.difference)}`}
                >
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
      )}
      {month.unplaced !== 0 && (
        <p className="text-sm text-amber-700">
          Not placed: {money(month.unplaced, currency)}
        </p>
      )}
    </section>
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

/** A group's lines as they stand: a confirmation holds until one moves in or out. */
const signature = (group: ReviewGroup): string =>
  group.lines.map((line) => line.id).join(",")

/** `2 Nov`; "No date" for a line the reader could not date. */
function shortDate(iso: string | null): string {
  if (!iso) return "No date"
  return new Date(`${iso}T00:00:00Z`).toLocaleString("en-US", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  })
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
  const confirmable = group.category !== null
  return (
    <details
      aria-label={group.label}
      open={group.category === null && !group.ignored}
      className={`rounded border ${group.category === null && !group.ignored ? "border-amber-300" : "border-gray-200"}`}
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
            className={`font-mono tabular-nums ${group.ignored ? "text-gray-500" : "text-gray-900"}`}
          >
            {money(group.total, currency)}
          </span>
        </span>
      </summary>
      <table className="w-full text-sm">
        <tbody>
          {group.lines.map((line) => {
            const ignored = group.ignored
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
                  {money(line.amount, currency)}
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
      {confirmable && !confirmed && (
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
