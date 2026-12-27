import React, { useState } from "react"
import Alert from "@components/ui/Alert"
import EmptyState from "@components/ui/EmptyState"
import Spinner from "@components/ui/Spinner"
import SpendLogDialog from "@components/features/wealth/SpendLogDialog"
import CardLinesButton from "@components/features/wealth/CardLinesButton"
import CardLinesDialog from "@components/features/wealth/CardLinesDialog"
import type { SpendMonthCategory } from "types/independence"
import { useExpenseSheets } from "@components/features/records/useExpenseSheets"
import { formatSpendMoney, monthLabel } from "@lib/independence/spendSummary"
import {
  EDIT_BUTTON,
  TD,
  TD_NUM,
  TH,
  TH_NUM,
} from "@components/features/records/recordsTable"

const ESTIMATED_TAG =
  "ml-2 rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600"

/**
 * One expense sheet per month with recorded spend, newest first. A month
 * expands into the categories it recorded. A sheet opens in the spend log at
 * its month, which saves as it always does.
 */
export default function ExpensesTab(): React.ReactElement {
  const { rows, currency, isLoading, unavailable } = useExpenseSheets()
  // The spend log is open: at a sheet's month, or (no month) at this one.
  const [log, setLog] = useState<{ month?: string } | null>(null)
  // The card lines behind one category's spend in one month.
  const [cardLines, setCardLines] = useState<{
    month: string
    category: SpendMonthCategory
  } | null>(null)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const toggle = (m: string): void =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (!next.delete(m)) next.add(m)
      return next
    })
  // Several currencies share "$"; the code says which one.
  const money = (n: number): string => formatSpendMoney(n, `${currency} `)
  // No budget to compare reads as a dash, not a zero.
  const budgetCell = (n: number | null): string =>
    n != null && n > 0 ? money(n) : "–"

  const enterButton = (
    <button type="button" onClick={() => setLog({})} className={EDIT_BUTTON}>
      {"Enter Spend"}
    </button>
  )

  if (unavailable) {
    return <Alert>{"Could not load your spend. Try again later."}</Alert>
  }
  if (isLoading) return <Spinner label="Loading…" />

  return (
    <>
      {rows.length === 0 ? (
        <EmptyState
          icon="fas fa-basket-shopping"
          title="No spend recorded"
          description="Months appear here once you record their spend."
          action={enterButton}
        />
      ) : (
        <>
          <div className="mb-3 flex justify-end">{enterButton}</div>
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
                {rows.map((r) => {
                  const open = expanded.has(r.month)
                  return (
                    <React.Fragment key={r.month}>
                      <tr>
                        <td className={TD}>
                          <button
                            type="button"
                            onClick={() => toggle(r.month)}
                            aria-expanded={open}
                            aria-label={`${open ? "Hide" : "Show"} categories for ${monthLabel(r.month)}`}
                            className="-ml-1 mr-1 inline-flex h-6 w-6 items-center justify-center rounded text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-independence-500"
                          >
                            <i
                              aria-hidden="true"
                              className={`fas fa-chevron-right text-xs transition-transform ${open ? "rotate-90" : ""}`}
                            ></i>
                          </button>
                          {monthLabel(r.month)}
                          {r.estimated && (
                            <span className={ESTIMATED_TAG}>{"Estimated"}</span>
                          )}
                        </td>
                        <td className={TD_NUM}>{money(r.actual)}</td>
                        <td className={TD_NUM}>{budgetCell(r.budget)}</td>
                        <td className={TD}>{r.debitedFrom ?? "–"}</td>
                        <td className={`${TD} text-right`}>
                          <button
                            type="button"
                            onClick={() => setLog({ month: r.month })}
                            aria-label={`Edit spend ${monthLabel(r.month)}`}
                            className={EDIT_BUTTON}
                          >
                            {"Edit"}
                          </button>
                        </td>
                      </tr>
                      {open &&
                        r.categories.map((c) => (
                          <tr key={c.categoryLabelId} className="bg-gray-50/60">
                            <td className={`${TD} pl-12 text-gray-700`}>
                              {c.categoryName}
                              {c.estimated && (
                                <span className={ESTIMATED_TAG}>
                                  {"Estimated"}
                                </span>
                              )}
                            </td>
                            <td className={`${TD_NUM} text-gray-700`}>
                              {c.cardTotal == null ? (
                                money(c.actual)
                              ) : (
                                <CardLinesButton
                                  label={`Statement lines for ${c.categoryName}, ${monthLabel(r.month)}`}
                                  onClick={() =>
                                    setCardLines({
                                      month: r.month,
                                      category: c,
                                    })
                                  }
                                >
                                  {money(c.actual)}
                                </CardLinesButton>
                              )}
                            </td>
                            <td className={`${TD_NUM} text-gray-500`}>
                              {budgetCell(c.budget)}
                            </td>
                            <td className={TD} colSpan={2}></td>
                          </tr>
                        ))}
                    </React.Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="mt-3 text-xs text-gray-500">
        {"Shows the last 24 months."}
      </p>
      {cardLines && (
        <CardLinesDialog
          month={cardLines.month}
          category={cardLines.category}
          money={money}
          spent={
            cardLines.category.typed == null
              ? undefined
              : {
                  typed: cardLines.category.typed,
                  actual: cardLines.category.actual,
                }
          }
          onClose={() => setCardLines(null)}
        />
      )}
      {log && (
        <SpendLogDialog initialMonth={log.month} onClose={() => setLog(null)} />
      )}
    </>
  )
}
