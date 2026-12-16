import React from "react"
import useSwr from "swr"
import Dialog from "@components/ui/Dialog"
import Spinner from "@components/ui/Spinner"
import type { CardSpendLines, SpendSheetRow } from "types/independence"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { cardLinesKey } from "@utils/api/client/independence"
import { formatDate } from "@utils/formatters"
import { monthLabel } from "@lib/independence/spendSummary"

/**
 * The card lines behind one category's card total for a month, as recorded statements
 * hold them, with svc-retire's total: opened over Monthly Spend, so it stacks above it.
 */
export default function CardLinesDialog({
  month,
  category,
  money,
  spent,
  onClose,
}: {
  /** `YYYY-MM` */
  month: string
  category: Pick<SpendSheetRow, "categoryLabelId" | "categoryName">
  money: (n: number) => string
  /** The month's figures for this category, so the card total reconciles to it. */
  spent?: { typed: number; actual: number }
  onClose: () => void
}): React.ReactElement {
  const key = cardLinesKey(month, category.categoryLabelId)
  const { data, error } = useSwr<CardSpendLines>(key, simpleFetcher(key))

  let body: React.ReactNode
  if (error && !data) {
    body = (
      <p role="alert" className="text-sm text-loss">
        Could not load the card lines.
      </p>
    )
  } else if (!data) {
    body = <Spinner label="Loading…" />
  } else if (data.data.length === 0) {
    body = (
      <p className="text-sm text-gray-600">
        No card lines are recorded for this month.
      </p>
    )
  } else {
    body = (
      <table className="w-full text-sm">
        <thead className="sr-only">
          <tr>
            <th>Date</th>
            <th>Description</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {data.data.map((line, i) => (
            <tr key={i} className="border-b border-gray-100">
              <td className="whitespace-nowrap py-1.5 pr-3 text-xs text-gray-500">
                {formatDate(line.date, { day: "numeric", month: "short" })}
              </td>
              <td className="py-1.5 pr-3 text-gray-900">
                {line.description}
                {line.lastFour && (
                  <span className="block text-xs text-gray-500">
                    card {line.lastFour}
                  </span>
                )}
              </td>
              <td className="whitespace-nowrap py-1.5 text-right font-mono tabular-nums text-gray-900">
                {money(line.amount)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th
              scope="row"
              colSpan={2}
              className="pt-2 text-left font-medium text-gray-900"
            >
              Card total
            </th>
            <td className="pt-2 text-right font-mono font-semibold tabular-nums text-gray-900">
              {money(data.total)}
            </td>
          </tr>
          {spent && (
            <>
              <tr>
                <th
                  scope="row"
                  colSpan={2}
                  className="pt-1 text-left font-normal text-gray-700"
                >
                  Entered by hand
                </th>
                <td className="pt-1 text-right font-mono tabular-nums text-gray-900">
                  {money(spent.typed)}
                </td>
              </tr>
              <tr>
                <th
                  scope="row"
                  colSpan={2}
                  className="pt-1 text-left font-medium text-gray-900"
                >
                  Spent
                </th>
                <td className="pt-1 text-right font-mono font-semibold tabular-nums text-gray-900">
                  {money(spent.actual)}
                </td>
              </tr>
            </>
          )}
        </tfoot>
      </table>
    )
  }

  return (
    <Dialog
      title={`${category.categoryName} on card, ${monthLabel(month)}`}
      onClose={onClose}
      maxWidth="lg"
      scrollable
      zClass="z-[60]"
      footer={<Dialog.CancelButton onClick={onClose} label="Close" />}
    >
      {body}
    </Dialog>
  )
}
