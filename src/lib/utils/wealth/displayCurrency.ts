import type { Currency, Portfolio } from "types/beancounter"

/**
 * The currency wealth is shown in until the user picks another: their base
 * currency when it is a known one, else the first portfolio currency that is,
 * else the first currency. Null until the currencies are known. Never a
 * hardcoded USD: a wholly-SGD user must default to SGD.
 */
export function defaultDisplayCurrency(
  currencies: Currency[],
  baseCurrencyCode: string | undefined,
  sourceCurrencyCodes: string[],
): Currency | null {
  if (currencies.length === 0) return null
  if (baseCurrencyCode) {
    const preferred = currencies.find((c) => c.code === baseCurrencyCode)
    if (preferred) return preferred
  }
  const sourcePreferred = sourceCurrencyCodes
    .map((code) => currencies.find((c) => c.code === code))
    .find((c): c is Currency => Boolean(c))
  return sourcePreferred || currencies[0]
}

/** The currencies the user's money is in: every base, then every reporting one. */
export function portfolioCurrencyCodes(
  portfolios: Pick<Portfolio, "base" | "currency">[],
): string[] {
  return [
    ...portfolios.map((p) => p.base.code),
    ...portfolios.map((p) => p.currency.code),
  ]
}
