import React, { useState } from "react"
import useSwr from "swr"
import Dialog from "@components/ui/Dialog"
import Spinner from "@components/ui/Spinner"
import TabBar, { type TabItem } from "@components/ui/TabBar"
import type {
  CardSpendLine,
  CardSpendLines,
  SpendSheetRow,
} from "types/independence"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { cardLinesKey } from "@utils/api/client/independence"
import { formatDate } from "@utils/formatters"
import { monthLabel } from "@lib/independence/spendSummary"
import StatementKindIcon from "./StatementKindIcon"

type View = "date" | "account"
const VIEWS: readonly TabItem<View>[] = [
  { id: "date", label: "By date" },
  { id: "account", label: "By account" },
]

/** What a last four digits are of; not said while the kind of statement is unknown. */
const numbered = (kind: CardSpendLine["kind"]): string => {
  if (!kind) return "ending"
  return kind === "BANK" ? "account" : "card"
}

/** The card or bank account a line is on: "DBS · card 1111", as far as it is known. */
const accountName = ({
  kind,
  issuer,
  lastFour,
}: Pick<CardSpendLine, "kind" | "issuer" | "lastFour">): string =>
  [issuer, lastFour ? `${numbered(kind)} ${lastFour}` : null]
    .filter(Boolean)
    .join(" · ")

/**
 * The statement lines behind one category's card total for a month, by date or by the card
 * or bank account they are on, with svc-retire's totals: opened over Monthly Spend, so it
 * stacks above it.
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
  const [view, setView] = useState<View>("date")
  const { data, error } = useSwr<CardSpendLines>(key, simpleFetcher(key))

  let body: React.ReactNode
  if (error && !data) {
    body = (
      <p role="alert" className="text-sm text-loss">
        Could not load the statement lines.
      </p>
    )
  } else if (!data) {
    body = <Spinner label="Loading…" />
  } else if (data.data.length === 0) {
    body = (
      <p className="text-sm text-gray-600">
        No statement lines are recorded for this month.
      </p>
    )
  } else {
    const lineRow = (
      line: CardSpendLine,
      index: number,
      account: string | null,
    ): React.ReactElement => (
      <tr key={index} className="border-b border-gray-100">
        <td className="whitespace-nowrap py-1.5 pl-2 pr-3 text-xs text-gray-500">
          {formatDate(line.date, { day: "numeric", month: "short" })}
        </td>
        <td className="py-1.5 pr-3 text-gray-900">
          {line.description}
          {account && (
            <span className="block text-xs text-gray-500">{account}</span>
          )}
        </td>
        <td className="whitespace-nowrap py-1.5 text-right font-mono tabular-nums text-gray-900">
          {money(line.amount)}
        </td>
      </tr>
    )
    body = (
      <>
        {data.accounts && (
          <div className="mb-3">
            <TabBar
              tabs={VIEWS}
              active={view}
              onChange={setView}
              label="List lines by"
              size="sm"
            />
          </div>
        )}
        <table className="w-full text-sm">
          <thead className="sr-only">
            <tr>
              <th>Date</th>
              <th>Description</th>
              <th>Amount</th>
            </tr>
          </thead>
          {view === "account" && data.accounts ? (
            data.accounts.map((account, i) => (
              <tbody key={i}>
                <tr className="border-b border-gray-200 bg-gray-50 font-medium text-gray-900">
                  <th
                    scope="rowgroup"
                    colSpan={2}
                    className="py-1.5 pl-2 pr-3 text-left"
                  >
                    <span className="flex items-center gap-1.5">
                      {account.kind && (
                        <StatementKindIcon kind={account.kind} />
                      )}
                      {accountName(account) || "Account not known"}
                    </span>
                  </th>
                  <td className="whitespace-nowrap py-1.5 text-right font-mono tabular-nums">
                    {money(account.total)}
                  </td>
                </tr>
                {account.data.map((line, j) => lineRow(line, j, null))}
              </tbody>
            ))
          ) : (
            <tbody>
              {data.data.map((line, i) => lineRow(line, i, accountName(line)))}
            </tbody>
          )}
          <tfoot>
            <tr>
              <th
                scope="row"
                colSpan={2}
                className="pt-2 text-left font-medium text-gray-900"
              >
                Statement total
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
      </>
    )
  }

  return (
    <Dialog
      title={`${category.categoryName} on statements, ${monthLabel(month)}`}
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
