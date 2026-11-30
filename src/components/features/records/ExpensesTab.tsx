import React, { useState } from "react"
import Alert from "@components/ui/Alert"
import EmptyState from "@components/ui/EmptyState"
import Spinner from "@components/ui/Spinner"
import SpendLogDialog from "@components/features/wealth/SpendLogDialog"
import { useExpenseSheets } from "@components/features/records/useExpenseSheets"
import { formatSpendMoney, monthLabel } from "@lib/independence/spendSummary"
import {
  EDIT_BUTTON,
  TD,
  TD_NUM,
  TH,
  TH_NUM,
} from "@components/features/records/recordsTable"

/**
 * One expense sheet per month with recorded spend, newest first. A sheet
 * opens in the spend log at its month, which saves as it always does.
 */
export default function ExpensesTab(): React.ReactElement {
  const { rows, currency, isLoading, unavailable } = useExpenseSheets()
  const [month, setMonth] = useState<string | null>(null)
  // Several currencies share "$"; the code says which one.
  const money = (n: number): string => formatSpendMoney(n, `${currency} `)

  if (unavailable) {
    return <Alert>{"Could not load your spend. Try again later."}</Alert>
  }
  if (isLoading) return <Spinner label="Loading…" />

  return (
    <>
      {rows.length === 0 ? (
        <EmptyState
          icon="fas fa-receipt"
          title="No spend recorded"
          description="Months appear here once you record their spend."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className={TH}>{"Month"}</th>
                <th className={TH_NUM}>{"Spent"}</th>
                <th className={TH_NUM}>{"Budget"}</th>
                <th className={TH}>{"Debited from"}</th>
                <th className={TH}>
                  <span className="sr-only">{"Actions"}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {rows.map((r) => (
                <tr key={r.month}>
                  <td className={TD}>
                    {monthLabel(r.month)}
                    {r.estimated && (
                      <span className="ml-2 rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600">
                        {"Estimated"}
                      </span>
                    )}
                  </td>
                  <td className={TD_NUM}>{money(r.actual)}</td>
                  <td className={TD_NUM}>
                    {r.budget > 0 ? money(r.budget) : "–"}
                  </td>
                  <td className={TD}>{r.debitedFrom ?? "–"}</td>
                  <td className={`${TD} text-right`}>
                    <button
                      type="button"
                      onClick={() => setMonth(r.month)}
                      aria-label={`Edit spend ${monthLabel(r.month)}`}
                      className={EDIT_BUTTON}
                    >
                      {"Edit"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-gray-500">
        {"Shows the last 24 months."}
      </p>
      {month && (
        <SpendLogDialog initialMonth={month} onClose={() => setMonth(null)} />
      )}
    </>
  )
}
