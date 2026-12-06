import React from "react"
import { CurrencyTotals } from "@lib/trns/proposedAmount"

interface ProposedSummaryProps {
  transactionCount: number
  /** Present in the aggregated view: the group count and distinct assets. */
  aggregated?: { groups: number; uniqueAssets: number }
  totals: CurrencyTotals[]
}

const money = (value: number): string => value.toFixed(2)

export default function ProposedSummary({
  transactionCount,
  aggregated,
  totals,
}: ProposedSummaryProps): React.ReactElement {
  return (
    <div className="mt-4 bg-gray-50 p-3 sm:p-4 rounded-lg text-sm">
      <div className="flex flex-wrap gap-x-8 gap-y-3">
        <div>
          <div className="text-gray-500">
            {aggregated ? "Aggregated Groups" : "Total Transactions"}
          </div>
          <div className="font-semibold">
            {aggregated ? aggregated.groups : transactionCount}
          </div>
          {aggregated && (
            <div className="text-xs text-gray-500">
              ({transactionCount} underlying)
            </div>
          )}
        </div>
        {aggregated && (
          <div>
            <div className="text-gray-500">Unique Assets</div>
            <div className="font-semibold">{aggregated.uniqueAssets}</div>
          </div>
        )}
      </div>
      {totals.length > 0 && (
        <table className="mt-3 w-full max-w-2xl">
          <thead>
            <tr className="text-gray-500 text-left">
              <th className="font-normal pr-4">Currency</th>
              <th className="font-normal pr-4 text-right">Fees</th>
              <th className="font-normal pr-4 text-right">Sales</th>
              <th className="font-normal pr-4 text-right">Purchases</th>
              <th className="font-normal text-right">Balance</th>
            </tr>
          </thead>
          <tbody className="font-semibold font-mono tabular-nums">
            {totals.map((t) => (
              <tr key={t.currency}>
                <td className="pr-4 font-sans">{t.currency}</td>
                <td className="pr-4 text-right">{money(t.fees)}</td>
                <td className="pr-4 text-right text-emerald-700">
                  {money(t.sales)}
                </td>
                <td className="pr-4 text-right text-red-700">
                  {money(t.purchases)}
                </td>
                <td
                  className={`text-right ${
                    t.balance >= 0 ? "text-emerald-700" : "text-red-700"
                  }`}
                >
                  {money(t.balance)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
