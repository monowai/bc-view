import type { Currency } from "types/beancounter"

/** What of a total is an amount of money; the rest is the same in any currency. */
const AMOUNTS = [
  "marketValue",
  "costValue",
  "purchases",
  "sales",
  "cash",
  "income",
  "dividends",
  "gain",
  "gainOnDay",
  "gainOnDayValue",
  "realisedGain",
  "unrealisedGain",
  "totalGain",
] as const

type Amounts = Partial<Record<(typeof AMOUNTS)[number], number | null>>

export type Totals = Amounts & { currency: Currency }

/** Totals in the currency shown: the amounts and their label change together. */
export function convertTotals<T extends Totals>(
  totals: T,
  convert: (amount: number | null) => number | null,
  currency: Currency,
): T {
  const converted: Amounts = {}
  for (const amount of AMOUNTS) {
    const value = totals[amount]
    if (value !== undefined) converted[amount] = convert(value)
  }
  return { ...totals, ...converted, currency }
}
