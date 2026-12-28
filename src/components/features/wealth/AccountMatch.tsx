import React, { useState } from "react"
import type {
  AccountStatementPreview,
  LineCandidate,
  LinePreview,
} from "types/beancounter"
import PayslipEditor from "@components/features/independence/PayslipEditor"
import {
  candidateKey,
  balanceAfter,
  type LinePicks,
  POST_AS_NEW,
} from "@lib/independence/bankStatement"
import type { MovedLine } from "@lib/independence/statementSpend"
import { countOf } from "@utils/formatters"
import { money, shortDate } from "./statementFormat"
import Spinner from "@components/ui/Spinner"

type PayslipRef = NonNullable<LineCandidate["payslip"]>

const nameOf = ({ payslip, description }: LineCandidate): string =>
  payslip ? "payslip" : (description ?? "transaction")

const entryLabel = (entry: LineCandidate, currency: string): string =>
  `${nameOf(entry)} of ${shortDate(entry.date)}, ${money(entry.amount, currency)}`

/**
 * What recording a bank statement does to its cash account: the lines that settle something
 * waiting there, those it already holds, those the user has to decide on, and how many are
 * new. Then whether the account comes to the statement's closing balance; an adjustment is
 * posted only when the user asks for it. An account that keeps only the closing balance shows just the
 * lines matched, and nothing when there are none.
 */
export default function AccountMatch({
  lines,
  preview,
  error,
  currency,
  replaced,
  picks,
  onPick,
  adjustment,
  onAdjust,
  onPayslipChanged,
  everyLine,
}: {
  lines: MovedLine[]
  preview: AccountStatementPreview | undefined
  error: string | null
  currency: string
  /** Spend entered by hand that recording puts back in the account; null when that cannot be told. */
  replaced: number | null
  picks: LinePicks
  onPick: (id: string, pick: string) => void
  /** What the user agreed to post; it stands only while the gap is that much. */
  adjustment: number | null
  onAdjust: (adjustment: number | null) => void
  /** A payslip was opened to be corrected: the lines are matched again. */
  onPayslipChanged: () => void
  /** Each line is posted; else only what settles an entry is, and the closing balance holds the rest. */
  everyLine: boolean
}): React.ReactElement | null {
  const [editing, setEditing] = useState<{
    payslip: PayslipRef
    line: MovedLine
  } | null>(null)
  if (error)
    return (
      <p role="alert" className="text-sm text-loss">
        {error}
      </p>
    )
  if (!preview) return <Spinner label="Checking the account…" />
  const byId = new Map(lines.map((l) => [l.id, l]))
  const matched = preview.lines.filter((l) => l.match !== "NEW")
  if (!everyLine && matched.length === 0) return null
  const { recorded, closing } = preview.balance
  const { after, gap } = balanceAfter(preview, replaced ?? 0)
  return (
    <section
      aria-labelledby="account-match"
      className="flex flex-col gap-2 text-sm"
    >
      <h3 id="account-match" className="font-semibold text-gray-900">
        Cash account
      </h3>
      <p className="text-gray-600">
        {everyLine
          ? `${countOf(preview.lines.length - matched.length, "new line")} to post. Nothing is posted until every line is confirmed.`
          : "These lines have a transaction of their own in the account. One waiting there is settled once every line is confirmed."}
      </p>
      {matched.length > 0 && (
        <ul className="flex flex-col divide-y divide-gray-100">
          {matched.map((match) => {
            const line = byId.get(match.id)
            return (
              line && (
                <li
                  key={match.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-1.5"
                >
                  <span>
                    <span className="text-gray-500">
                      {shortDate(line.date)}
                    </span>{" "}
                    {line.description}{" "}
                    <span className="font-mono tabular-nums">
                      {money(
                        line.credit ? line.amount : -line.amount,
                        currency,
                      )}
                    </span>
                  </span>
                  <MatchedAs
                    line={line}
                    match={match}
                    currency={currency}
                    pick={picks[match.id]}
                    onPick={(pick) => onPick(match.id, pick)}
                    onEdit={(payslip) => setEditing({ payslip, line })}
                    everyLine={everyLine}
                  />
                </li>
              )
            )
          })}
        </ul>
      )}
      {everyLine && (
        <>
          <dl className="grid grid-cols-[auto_auto] justify-start gap-x-4 font-mono tabular-nums">
            <dt className="font-sans text-gray-600">Recorded now</dt>
            <dd className="text-right">{money(recorded, currency)}</dd>
            {!!replaced && (
              <>
                <dt className="font-sans text-gray-600">
                  Entered by hand, replaced
                </dt>
                <dd className="text-right">{money(replaced, currency)}</dd>
              </>
            )}
            <dt className="font-sans text-gray-600">With this statement</dt>
            <dd className="text-right">{money(after, currency)}</dd>
            {closing !== null && (
              <>
                <dt className="font-sans text-gray-600">Statement closes at</dt>
                <dd className="text-right">{money(closing, currency)}</dd>
              </>
            )}
          </dl>
          {closing === null && (
            <p className="text-amber-700">
              No closing balance was read, so a missing line would not show
              here. Check the lines against your statement.
            </p>
          )}
          {closing !== null && replaced === null && (
            <p className="text-amber-700">
              This replaces spend you entered by hand, so check the
              account&apos;s balance once the statement is recorded.
            </p>
          )}
          {replaced !== null && gap === 0 && (
            <p className="text-gain">The account comes to the statement.</p>
          )}
          {replaced !== null && gap !== null && gap !== 0 && (
            <div className="flex flex-col gap-1 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-amber-900">
              <p>
                The account would be {money(Math.abs(gap), currency)}{" "}
                {gap > 0 ? "short of" : "over"} the statement. Something before
                this statement may be missing or recorded twice.
              </p>
              <label className="flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={adjustment === gap}
                  onChange={(e) => onAdjust(e.target.checked ? gap : null)}
                />
                Post an adjustment of {money(gap, currency)}
              </label>
            </div>
          )}
        </>
      )}
      {editing && (
        <PayslipEditor
          batch={editing.payslip.batch}
          payDate={editing.payslip.payDate}
          bankPaid={{
            net: money(editing.line.amount, currency),
            date: editing.line.date,
          }}
          onClose={() => {
            setEditing(null)
            onPayslipChanged()
          }}
        />
      )}
    </section>
  )
}

/** What one line was matched to, and what the user has to say about it. */
function MatchedAs({
  line,
  match: { match, candidates },
  currency,
  pick,
  onPick,
  onEdit,
  everyLine,
}: {
  line: MovedLine
  match: LinePreview
  currency: string
  pick: string | undefined
  onPick: (pick: string) => void
  onEdit: (payslip: PayslipRef) => void
  everyLine: boolean
}): React.ReactElement {
  const [entry] = candidates
  if (match === "RECORDED")
    return <span className="text-gray-500">Already in the account</span>
  if (match === "SETTLES")
    return (
      <span className="text-gain">
        Settles the {entryLabel(entry, currency)}
      </span>
    )
  if (match === "CHOOSE")
    return (
      <select
        aria-label={`Which entry is ${line.description}?`}
        value={pick ?? ""}
        onChange={(e) => onPick(e.target.value)}
        className="rounded border border-amber-400 px-1 py-0.5"
      >
        <option value="">Which entry is this?</option>
        {candidates.map((c) => (
          <option key={candidateKey(c)} value={candidateKey(c)}>
            {entryLabel(c, currency)}
          </option>
        ))}
        <option value={POST_AS_NEW}>
          None of these{everyLine && ": post it"}
        </option>
      </select>
    )
  return (
    <span className="flex flex-wrap items-center gap-2 text-amber-700">
      Your {entryLabel(entry, currency)} has another net pay.
      <button
        type="button"
        onClick={() => entry.payslip && onEdit(entry.payslip)}
        className="rounded border border-independence-500 px-2 py-0.5 text-xs font-medium text-independence-700 hover:bg-independence-50"
      >
        Correct payslip
      </button>
      <label className="flex items-center gap-1 text-xs text-gray-600">
        <input
          type="checkbox"
          checked={pick === POST_AS_NEW}
          onChange={(e) => onPick(e.target.checked ? POST_AS_NEW : "")}
        />
        Not this payslip{everyLine && ": post it"}
      </label>
    </span>
  )
}
