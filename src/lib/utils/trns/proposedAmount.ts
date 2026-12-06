import { AggregatedTransaction, ProposedTransaction } from "types/proposed"
import { calculateTradeAmount } from "./tradeUtils"

/** The amount a proposed trade carries after its review edits, net of its own tax. */
export const editedTradeAmount = (t: ProposedTransaction): number =>
  calculateTradeAmount(
    t.quantity,
    t.editedPrice ?? t.price,
    t.tax,
    t.editedFees ?? t.fees ?? 0,
    t.trnType,
  )

/** A dividend edited down to nothing records no income, so it is not saved. */
export const isWorthlessDividend = (t: ProposedTransaction): boolean =>
  t.trnType === "DIVI" && editedTradeAmount(t) <= 0

export interface CurrencyTotals {
  currency: string
  sales: number
  purchases: number
  fees: number
  balance: number
}

/** Review totals, one row per trade currency: amounts in different currencies are never added. */
export const totalsByCurrency = (
  trns: ProposedTransaction[],
): CurrencyTotals[] => {
  const byCurrency = new Map<string, CurrencyTotals>()
  for (const t of trns) {
    const currency = t.tradeCurrency.code
    const totals = byCurrency.get(currency) ?? {
      currency,
      sales: 0,
      purchases: 0,
      fees: 0,
      balance: 0,
    }
    const amount = editedTradeAmount(t)
    if (t.trnType === "SELL") totals.sales += amount
    else if (t.trnType === "BUY") totals.purchases += amount
    totals.fees += t.editedFees ?? t.fees ?? 0
    totals.balance = totals.sales - totals.purchases
    byCurrency.set(currency, totals)
  }
  return [...byCurrency.values()].sort((a, b) =>
    a.currency.localeCompare(b.currency),
  )
}

/** Each group's percentage share of the gross amount in its own trade currency, by aggregateKey. */
export const weightWithinCurrency = (
  groups: AggregatedTransaction[],
): Map<string, number> => {
  const currencyTotals = new Map<string, number>()
  for (const g of groups) {
    const code = g.tradeCurrency.code
    currencyTotals.set(
      code,
      (currencyTotals.get(code) ?? 0) + Math.abs(g.totalAmount),
    )
  }
  return new Map(
    groups.map((g) => {
      const total = currencyTotals.get(g.tradeCurrency.code) ?? 0
      return [
        g.aggregateKey,
        total > 0 ? (Math.abs(g.totalAmount) / total) * 100 : 0,
      ]
    }),
  )
}
