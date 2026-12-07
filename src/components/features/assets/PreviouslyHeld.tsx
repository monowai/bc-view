import React from "react"
import useSWR from "swr"
import { simpleFetcher, tradeKeyMulti } from "@utils/api/fetchHelper"
import { formatDate, formatMoney, formatPrice } from "@lib/formatters"
import { Portfolio, Position, Transaction } from "types/beancounter"

export interface ClosedHolding {
  portfolio: Portfolio
  position: Position
  closedOn: string
}

interface PreviouslyHeldProps {
  assetId: string
  closed: ClosedHolding[]
}

/** The sale that closed the position: a SELL in that portfolio on its closed date. */
function closingSale(
  trades: Transaction[],
  portfolioId: string,
  closedOn: string,
): Transaction | undefined {
  return trades.findLast(
    (t) =>
      t.trnType === "SELL" &&
      t.portfolio.id === portfolioId &&
      t.tradeDate === closedOn,
  )
}

const th =
  "px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider"

/**
 * Portfolios that held the asset and sold out: when, at what price, and the
 * gain realised. Prices and gains are in the asset's trade currency.
 */
export default function PreviouslyHeld({
  assetId,
  closed,
}: PreviouslyHeldProps): React.ReactElement {
  const key = tradeKeyMulti(
    assetId,
    closed.map((c) => c.portfolio.id),
  )
  const { data, error } = useSWR<{ data: Transaction[] }>(
    key,
    simpleFetcher(key),
  )
  const trades = data?.data ?? []
  // A failed load is not a missing sale: say so rather than show a dash.
  const noExit = error ? "Unavailable" : "-"

  return (
    <section
      aria-labelledby="previously-held-heading"
      className="mt-6 bg-white border border-gray-200 rounded-lg overflow-hidden"
    >
      <h3
        id="previously-held-heading"
        className="px-4 py-3 text-sm font-semibold text-gray-700 border-b border-gray-200"
      >
        {"Previously held"}
      </h3>
      <table className="min-w-full divide-y divide-gray-200">
        <thead className="bg-gray-50">
          <tr>
            <th className={`${th} text-left`}>{"Portfolio"}</th>
            <th className={`${th} text-right`}>{"Closed"}</th>
            <th className={`${th} text-right`}>{"Exit price"}</th>
            <th className={`${th} text-right hidden md:table-cell`}>
              {"Realised gain"}
            </th>
          </tr>
        </thead>
        <tbody className="bg-white divide-y divide-gray-200">
          {closed.map(({ portfolio, position, closedOn }) => {
            const exit = closingSale(trades, portfolio.id, closedOn)
            const trade = position.moneyValues?.TRADE
            return (
              <tr key={portfolio.id}>
                <td className="px-4 py-3">
                  <div className="font-medium text-gray-900">
                    {portfolio.code}
                  </div>
                  <div className="text-xs text-gray-500">{portfolio.name}</div>
                </td>
                <td className="px-4 py-3 text-right text-gray-700 tabular-nums">
                  {formatDate(closedOn)}
                </td>
                <td
                  className="px-4 py-3 text-right text-gray-900 tabular-nums"
                  data-testid="exit-price"
                >
                  {exit
                    ? `${formatPrice(exit.price)} ${exit.tradeCurrency.code}`
                    : noExit}
                </td>
                <td className="px-4 py-3 text-right tabular-nums hidden md:table-cell">
                  {trade ? (
                    <span
                      className={
                        trade.realisedGain >= 0
                          ? "text-emerald-700"
                          : "text-red-600"
                      }
                    >
                      {`${trade.realisedGain > 0 ? "+" : ""}${formatMoney(trade.realisedGain, trade.currency.code)}`}
                    </span>
                  ) : (
                    "-"
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}
