import React, { useState } from "react"
import useSwr, { useSWRConfig } from "swr"
import type {
  RecordedStatement,
  StatementDeleteResponse,
  StatementKind,
} from "types/independence"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { countOf, formatCurrency } from "@utils/formatters"
import {
  deleteStatement,
  isSpendKey,
  spendStatementsKey,
} from "@utils/api/client/independence"
import { readErrorMessage } from "@utils/api/readErrorMessage"
import { monthLabel } from "@lib/independence/spendSummary"
import Spinner from "@components/ui/Spinner"
import StatementKindIcon, { kindName } from "./StatementKindIcon"

const months = (list: string[]): string => list.map(monthLabel).join(", ")

/** A statement as the user knows it: its bank, or its kind, the account when known, and its date. */
export const titleOf = (
  s: Pick<
    RecordedStatement,
    "issuer" | "kind" | "statementDate" | "lastFour" | "unbilled"
  >,
): string =>
  [
    s.issuer ?? kindName(s.kind),
    s.lastFour &&
      `${s.kind === "BANK" ? "account" : "card"} ending ${s.lastFour}`,
    s.unbilled && s.statementDate
      ? `unbilled to ${s.statementDate}`
      : s.statementDate,
  ]
    .filter(Boolean)
    .join(" · ")

/** What a delete did: the lines taken out, or the spend kept in the budget. */
type Deleted = StatementDeleteResponse & { keptSpend: boolean }

function deletedSummary(deleted: Deleted): string {
  if (deleted.keptSpend) return "Deleted. Its spend stays in the budget."
  if (deleted.lines === 0) return "Deleted. No total changed."
  return `Deleted: ${countOf(deleted.lines, "line")} taken out of ${months(deleted.months)}.`
}

/**
 * The card statements the user recorded, each to be continued or deleted. Card totals
 * add up across statements, each line counted once; deleting one takes out the lines
 * no other recorded statement holds, leaving the manual spend. Continuing one opens its
 * lines for review again through [onContinue]. A statement can instead be deleted with
 * its spend kept in the budget. One with lines left to confirm, unless unbilled, is marked and not counted:
 * it shows how far it is confirmed in place of a total, and has no spend to keep. Nor has one
 * unbilled, as its statement will bring the same spend.
 */
export default function RecordedStatements({
  onContinue,
}: {
  onContinue: (id: string, kind: StatementKind) => void
}): React.ReactElement | null {
  const { data, error } = useSwr<{ data: RecordedStatement[] }>(
    spendStatementsKey,
    simpleFetcher(spendStatementsKey),
  )
  const { mutate } = useSWRConfig()
  /** The statement whose deletion is being asked about. */
  const [asking, setAsking] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleted, setDeleted] = useState<Deleted | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  /** Give back the manual spend the statement took off; asked only where it took some. */
  const [giveBack, setGiveBack] = useState(true)

  const remove = async (
    id: string,
    keepSpend: boolean,
    restoreManual = false,
  ): Promise<void> => {
    setDeleting(true)
    setDeleteError(null)
    setDeleted(null)
    try {
      const res = await deleteStatement(id, keepSpend, restoreManual)
      if (!res.ok) {
        setDeleteError(
          await readErrorMessage(res, "The statement could not be deleted"),
        )
        return
      }
      setDeleted({
        ...((await res.json()) as StatementDeleteResponse),
        keptSpend: keepSpend,
      })
      setAsking(null)
      void mutate(isSpendKey)
    } catch {
      setDeleteError("The statement could not be deleted. Try again.")
    } finally {
      setDeleting(false)
    }
  }

  if (error && !data)
    return (
      <p role="alert" className="text-sm text-loss">
        Could not load your recorded statements.
      </p>
    )
  if (!data) return null

  return (
    <section
      aria-labelledby="recorded-statements"
      className="flex flex-col gap-2 border-t border-gray-200 pt-3"
    >
      <h3
        id="recorded-statements"
        className="text-sm font-semibold text-gray-900"
      >
        Recorded statements
      </h3>
      {deleted && (
        <p role="status" className="text-sm text-gray-700">
          {deletedSummary(deleted)}
        </p>
      )}
      {deleteError && (
        <p role="alert" className="text-sm text-loss">
          {deleteError}
        </p>
      )}
      {data.data.length === 0 ? (
        <p className="text-sm text-gray-600">No statements recorded yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-gray-100 text-sm">
          {data.data.map((s) => (
            <li key={s.id} className="flex flex-col gap-2 py-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex flex-col">
                  <span className="flex items-center gap-1.5 font-medium text-gray-900">
                    <StatementKindIcon kind={s.kind} />
                    {titleOf(s)}
                    {!s.counted && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">
                        <i
                          className="fas fa-circle-exclamation"
                          aria-hidden="true"
                        />
                        Unconfirmed spend
                      </span>
                    )}
                  </span>
                  <span className="text-gray-600">
                    {!s.counted ? (
                      <span className="text-amber-700">
                        {s.lines - s.unconfirmed} of {countOf(s.lines, "line")}{" "}
                        confirmed · not counted yet
                      </span>
                    ) : (
                      <>
                        {countOf(s.lines, "line")} · {s.currency}{" "}
                        {formatCurrency(s.total)}
                        {s.unbilled && " so far"}
                      </>
                    )}
                    {s.months.length > 0 && ` · ${months(s.months)}`}
                  </span>
                </div>
                {asking !== s.id && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={deleting}
                      aria-label={`Continue statement ${titleOf(s)}`}
                      onClick={() => onContinue(s.id, s.kind)}
                      className="rounded px-2 py-1 text-sm text-independence-700 hover:bg-independence-50 disabled:opacity-50"
                    >
                      Continue
                    </button>
                    <button
                      type="button"
                      disabled={deleting}
                      aria-label={`Delete statement ${titleOf(s)}`}
                      onClick={() => {
                        setAsking(s.id)
                        // Given back, it is withdrawn again beside the bank's own lines.
                        setGiveBack(s.kind !== "BANK")
                        setDeleteError(null)
                      }}
                      className="rounded px-2 py-1 text-sm text-loss hover:bg-red-50 disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
              {asking === s.id && (
                <div
                  role="group"
                  aria-label="Delete this statement?"
                  className="flex flex-col gap-2 rounded bg-gray-50 p-2 text-gray-700"
                >
                  <p className="font-medium text-gray-900">
                    Delete this statement?
                  </p>
                  {s.kind === "BANK" && s.counted && (
                    <p>
                      Its closing balance and expenses entry come out of the
                      cash account. Transactions it settled or posted stay
                      there.
                      {s.manualTaken > 0 &&
                        " Manual spend you give back is withdrawn again, beside them."}
                    </p>
                  )}
                  {!s.counted ? (
                    <p>Its spend is not counted yet, so no total changes.</p>
                  ) : (
                    <>
                      <p>
                        Remove its spend: its lines come out of{" "}
                        {months(s.months) || "the months they fell in"}, except
                        those another recorded statement also holds.
                        {s.manualTaken > 0 ? "" : " Manual spend stays."}
                      </p>
                      {s.manualTaken > 0 && (
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={giveBack}
                            onChange={(e) => setGiveBack(e.target.checked)}
                          />
                          Give back the {s.currency}{" "}
                          {formatCurrency(s.manualTaken)} of manual spend it
                          took off
                        </label>
                      )}
                      {!s.unbilled && (
                        <p>
                          Keep spend in budget: the statement goes, its card
                          spend stays counted.
                        </p>
                      )}
                    </>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void remove(s.id, false, s.manualTaken > 0 && giveBack)
                      }
                      disabled={deleting}
                      className="rounded bg-red-600 px-3 py-1 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      {!s.counted ? "Delete" : "Remove its spend"}
                    </button>
                    {s.counted && !s.unbilled && (
                      <button
                        type="button"
                        onClick={() => void remove(s.id, true)}
                        disabled={deleting}
                        className="rounded border border-red-600 px-3 py-1 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        Keep spend in budget
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setAsking(null)}
                      disabled={deleting}
                      className="rounded px-3 py-1 text-sm text-gray-700 hover:bg-gray-100"
                    >
                      Cancel
                    </button>
                    {deleting && <Spinner label="Deleting…" />}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
