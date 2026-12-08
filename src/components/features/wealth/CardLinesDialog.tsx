import React from "react"
import useSwr from "swr"
import Dialog from "@components/ui/Dialog"
import Spinner from "@components/ui/Spinner"
import type { CardSpendLine } from "types/independence"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { cardLinesKey } from "@utils/api/client/independence"
import { formatDate } from "@utils/formatters"
import { monthLabel } from "@lib/independence/spendSummary"

/**
 * The card lines behind one category's card total for a month, as recorded statements
 * hold them: opened over Monthly Spend, so it stacks above it.
 */
export default function CardLinesDialog({
  month,
  categoryLabelId,
  categoryName,
  cardTotal,
  money,
  onClose,
}: {
  /** `YYYY-MM` */
  month: string
  categoryLabelId: string
  categoryName: string
  /** svc-retire's card total for the category's month: what the lines add up to. */
  cardTotal: number
  money: (n: number) => string
  onClose: () => void
}): React.ReactElement {
  const key = cardLinesKey(month, categoryLabelId)
  const { data, error } = useSwr<{ data: CardSpendLine[] }>(
    key,
    simpleFetcher(key),
  )
  const lines = data?.data

  return (
    <Dialog
      title={`${categoryName} on card, ${monthLabel(month)}`}
      onClose={onClose}
      maxWidth="lg"
      scrollable
      zClass="z-[60]"
      footer={<Dialog.CancelButton onClick={onClose} label="Close" />}
    >
      {error && !data ? (
        <p role="alert" className="text-sm text-loss">
          Could not load the card lines.
        </p>
      ) : !lines ? (
        <Spinner label="Loading…" />
      ) : lines.length === 0 ? (
        <p className="text-sm text-gray-600">
          No card lines are recorded for this month.
        </p>
      ) : (
        <table className="w-full text-sm">
          <thead className="sr-only">
            <tr>
              <th>Date</th>
              <th>Description</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, i) => (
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
                {money(cardTotal)}
              </td>
            </tr>
          </tfoot>
        </table>
      )}
    </Dialog>
  )
}
