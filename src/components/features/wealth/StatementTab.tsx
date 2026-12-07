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
  type MerchantChoices,
  type StatementMonth,
  statementMerchants,
  statementMonths,
} from "@lib/independence/statementSpend"
import Spinner from "@components/ui/Spinner"

/** react-dropzone's form of what the reader takes: a PDF, or an image of a page. */
const ACCEPTED: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  "image/png": [],
  "image/jpeg": [],
  "image/webp": [],
  "image/gif": [],
}

const NOT_PLACED = ""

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
 * difference proposed. The user can move a merchant to another category.
 * Review only: nothing is saved until svc-retire records statements.
 */
export default function StatementTab(): React.ReactElement {
  const [file, setFile] = useState<File | null>(null)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [proposal, setProposal] = useState<StatementProposal | null>(null)
  const [choices, setChoices] = useState<MerchantChoices>({})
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
      setChoices({})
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
      setChoices({})
    } catch {
      if (!controller.signal.aborted)
        setError("The statement could not be read. Try again.")
    } finally {
      setReading(false)
    }
  }

  const currency = proposal?.currency ?? ""
  const months = proposal ? statementMonths(proposal, choices) : []
  const merchants = proposal ? statementMerchants(proposal, choices) : []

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
          <section aria-label="Merchants" className="flex flex-col gap-1">
            <h3 className="text-sm font-semibold text-gray-900">Merchants</h3>
            <table className="w-full text-sm">
              <tbody>
                {merchants.map((m) => (
                  <tr key={m.merchantKey} className="border-t border-gray-100">
                    <td className="py-1 pr-2 text-gray-900">
                      {m.name}
                      {m.name !== m.merchantKey && (
                        <span className="block text-xs text-gray-500">
                          {m.merchantKey}
                        </span>
                      )}
                      {m.lines > 1 && (
                        <span className="text-gray-500">
                          {" "}
                          · {m.lines} lines
                        </span>
                      )}
                      {m.undated > 0 && (
                        <span className="text-gray-500">
                          {" "}
                          · {m.undated} undated
                        </span>
                      )}
                    </td>
                    <td className="py-1 pr-2 text-right font-mono tabular-nums">
                      {money(m.amount, currency)}
                    </td>
                    <td className="py-1">
                      <select
                        aria-label={`Category for ${m.merchantKey}`}
                        value={m.category ?? NOT_PLACED}
                        onChange={(e) =>
                          setChoices({
                            ...choices,
                            [m.merchantKey]: e.target.value || null,
                          })
                        }
                        className={`rounded border px-1 py-0.5 text-sm ${m.category ? "border-gray-300" : "border-amber-400 bg-amber-50"}`}
                      >
                        <option value={NOT_PLACED}>Not placed</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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
              <th className="text-right font-normal">Typed</th>
              <th className="text-right font-normal">Read</th>
              <th className="text-right font-normal">Difference</th>
            </tr>
          </thead>
          <tbody className="font-mono tabular-nums">
            {compared.map((c) => (
              <tr key={c.category} className="border-t border-gray-100">
                <td className="py-1 font-sans text-gray-900">{c.category}</td>
                <td className="py-1 text-right">{money(c.typed, currency)}</td>
                <td className="py-1 text-right">{money(c.read, currency)}</td>
                <td
                  className={`py-1 text-right ${c.difference > 0 ? "text-loss" : c.difference < 0 ? "text-gain" : "text-gray-500"}`}
                >
                  {money(c.difference, currency, true)}
                </td>
              </tr>
            ))}
          </tbody>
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
