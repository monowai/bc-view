import { Currency, CurrencyOption } from "types/beancounter"
import { timesKnown } from "./known"

export function currencyOptions(currencies: Currency[]): CurrencyOption[] {
  return currencies.map((currency) => {
    return { value: currency.code, label: currency.code }
  })
}

export function toCurrencyOption(currency: Currency): CurrencyOption {
  return { value: currency.code, label: currency.code }
}

export function toCurrency(id: string, currencies: Currency[]): CurrencyOption {
  const currency = currencies.filter((option) => option.code === id)
  return toCurrencyOption(currency[0])
}

/**
 * `amount` converted at `rate`, or null when either is not known.
 * A missing rate is never 1: that would show and sum an amount in one
 * currency as if it were already in another.
 */
export function convertAt(
  amount: number | null,
  rate: number | null | undefined,
): number | null {
  // Nothing is nothing in any currency.
  return amount === 0 ? 0 : timesKnown(amount, rate ?? null)
}
