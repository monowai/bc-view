import React, { useState } from "react"
import useSwr, { useSWRConfig } from "swr"
import type {
  RecordedStatement,
  StatementDeleteResponse,
} from "types/independence"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { formatCurrency } from "@utils/formatters"
import {
  deleteStatement,
  isSpendKey,
  spendStatementsKey,
} from "@utils/api/client/independence"
import { readErrorMessage } from "@utils/api/readErrorMessage"
import { monthLabel } from "@lib/independence/spendSummary"
import Spinner from "@components/ui/Spinner"

const months = (list: string[]): string => list.map(monthLabel).join(", ")

const titleOf = (s: RecordedStatement): string =>
  [s.issuer ?? "Card statement", s.statementDate].filter(Boolean).join(" · ")

/**
 * The card statements the user recorded, each to be continued or deleted. Card totals
 * add up across statements, each line counted once; deleting one takes out the lines
 * no other recorded statement holds, leaving the manual spend. Continuing one opens its
 * lines for review again through [onContinue].
 */
export default function RecordedStatements({
  onContinue,
}: {
  onContinue: (id: string) => void
}): React.ReactElement | null {
  const { data, error } = useSwr<{ data: RecordedStatement[] }>(
    spendStatementsKey,
    simpleFetcher(spendStatementsKey),
  )
  const { mutate } = useSWRConfig()
  /** The statement whose deletion is being asked about. */
  const [asking, setAsking] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleted, setDeleted] = useState<StatementDeleteResponse | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const remove = async (id: string): Promise<void> => {
    setDeleting(true)
    setDeleteError(null)
    setDeleted(null)
    try {
      const res = await deleteStatement(id)
      if (!res.ok) {
        setDeleteError(
          await readErrorMessage(res, "The statement could not be deleted"),
        )
        return
      }
      setDeleted((await res.json()) as StatementDeleteResponse)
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
          {deleted.lines === 0
            ? "Deleted. Its lines are all held by another statement, so no total changed."
            : `Deleted: ${deleted.lines} line${deleted.lines === 1 ? "" : "s"} taken out of ${months(deleted.months)}.`}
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
                  <span className="font-medium text-gray-900">
                    {titleOf(s)}
                  </span>
                  <span className="text-gray-600">
                    {s.lines} line{s.lines === 1 ? "" : "s"} · {s.currency}{" "}
                    {formatCurrency(s.total)}
                    {s.months.length > 0 && ` · ${months(s.months)}`}
                  </span>
                </div>
                {asking !== s.id && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Continue statement ${titleOf(s)}`}
                      onClick={() => onContinue(s.id)}
                      className="rounded px-2 py-1 text-sm text-independence-700 hover:bg-independence-50"
                    >
                      Continue
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete statement ${titleOf(s)}`}
                      onClick={() => {
                        setAsking(s.id)
                        setDeleteError(null)
                      }}
                      className="rounded px-2 py-1 text-sm text-loss hover:bg-red-50"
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
                  <p>
                    Its lines come out of{" "}
                    {months(s.months) || "the months they fell in"}, except
                    those another recorded statement also holds. Manual spend
                    stays.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void remove(s.id)}
                      disabled={deleting}
                      className="rounded bg-red-600 px-3 py-1 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setAsking(null)}
                      disabled={deleting}
                      className="rounded px-3 py-1 text-sm text-gray-700 hover:bg-gray-100"
                    >
                      Keep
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
