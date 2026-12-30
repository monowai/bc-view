/**
 * Shared formatting utilities for currency, percentage, and date display.
 */

/**
 * Format a number as currency with locale-aware formatting.
 * @param value - Numeric value to format
 * @param fractionDigits - Number of decimal places (default: 2)
 * @returns Formatted currency string (e.g., "1,234.56")
 */
export const formatCurrency = (value: number, fractionDigits = 2): string => {
  return new Intl.NumberFormat(undefined, {
    style: "decimal",
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value)
}

/** An amount in its currency, to two places: "US$1,234.50". */
export const formatMoney = (value: number, currency: string): string =>
  new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)

/** {@link formatMoney} of a gain, which leads with a "+". */
export const formatSignedMoney = (value: number, currency: string): string =>
  `${value > 0 ? "+" : ""}${formatMoney(value, currency)}`

// Unit prices carry more places than money; show what was entered.
const PRICE_DISPLAY_DECIMALS = 6

/** Format a unit price to as many places as it was entered with, up to 6. */
export const formatPrice = (close: number): string =>
  close.toLocaleString(undefined, {
    maximumFractionDigits: PRICE_DISPLAY_DECIMALS,
  })

/**
 * Format a holding quantity: whole units bare, fractions to at most 4dp.
 * @param value - Quantity
 * @returns Locale-formatted string (e.g., "1,250", "0.1235")
 */
export const formatQuantity = (value: number): string =>
  new Intl.NumberFormat(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  }).format(value)

/**
 * Format a number as percentage from a decimal value.
 * @param value - Numeric value as decimal (e.g., 0.25 for 25%)
 * @param fractionDigits - Number of decimal places (default: 2)
 * @returns Formatted percentage string (e.g., "25.00%")
 */
export const formatPercent = (value: number, fractionDigits = 2): string => {
  return `${(value * 100).toFixed(fractionDigits)}%`
}

/** Stands for a figure that is not known. */
export const NO_FIGURE = "–"

/** A figure as `format` writes it, or [NO_FIGURE] when it is not known. */
export const formatKnown = (
  value: number | null,
  format: (known: number) => string,
): string => (value === null ? NO_FIGURE : format(value))

/** The sign a signed figure leads with: "+", "-", or nothing for zero. */
export const signOf = (value: number): string =>
  value > 0 ? "+" : value < 0 ? "-" : ""

/**
 * Format a decimal as a percentage carrying its sign, e.g. 0.16 -> "+16.00%".
 * Zero has no sign. A figure that is not known shows as [NO_FIGURE], never as 0%.
 */
export const formatSignedPercent = (
  value: number | null | undefined,
  fractionDigits = 2,
): string =>
  value == null
    ? NO_FIGURE
    : `${value > 0 ? "+" : ""}${formatPercent(value, fractionDigits)}`

/**
 * Format a number as percentage from a value that's already a percentage.
 * @param value - Numeric value already as percentage (e.g., 25 for 25%)
 * @param fractionDigits - Number of decimal places (default: 1)
 * @returns Formatted percentage string (e.g., "25.0%"), [NO_FIGURE] when not known
 */
export const formatPercentValue = (
  value: number | null,
  fractionDigits = 1,
): string => formatKnown(value, (v) => `${v.toFixed(fractionDigits)}%`)

/**
 * Format an already-percent value to a whole number without rounding a
 * small share away: 0.3 reads "<1%" and 99.7 reads ">99%", so "0%" and
 * "100%" are only ever shown when they are exact.
 */
export const formatWholePercent = (value: number): string => {
  const rounded = Math.round(value)
  if (rounded === 0 && value > 0) return "<1%"
  if (rounded === 100 && value < 100) return ">99%"
  return `${rounded}%`
}

/** `count` out of `total` as a whole percent, e.g. 170 of 1000 -> "17%". */
export const formatShare = (count: number, total: number): string =>
  formatWholePercent((count / total) * 100)

/** A date with no time component, e.g. "2026-08-04". */
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/

/**
 * Format a date string for display.
 *
 * Date-only strings are rendered as the calendar date they name, not shifted into the
 * viewer's timezone. `new Date("2026-08-04")` is midnight *UTC*, so west of UTC it
 * renders as the 3rd — a "last checked" or "as at" date silently reported a day early
 * for anyone in the Americas. Values that carry a time are left alone; converting those
 * to local time is correct.
 *
 * @param dateString - ISO date string
 * @param options - Intl.DateTimeFormatOptions (optional)
 * @returns Formatted date string (e.g., "Jan 15, 2024")
 */
export const formatDate = (
  dateString: string,
  options?: Intl.DateTimeFormatOptions,
): string => {
  const defaultOptions: Intl.DateTimeFormatOptions = {
    year: "numeric",
    month: "short",
    day: "numeric",
  }
  const resolved = options || defaultOptions
  // Pin only when the caller has not asked for a specific zone - an explicit
  // timeZone is a deliberate request and must win.
  const pinToUtc = DATE_ONLY.test(dateString) && !resolved.timeZone
  return new Date(dateString).toLocaleDateString(
    undefined,
    pinToUtc ? { ...resolved, timeZone: "UTC" } : resolved,
  )
}

/**
 * Format a number as currency with a symbol prefix using locale-aware formatting.
 * Identical contract to the former independence/formatters formatCurrency.
 * @param value - Numeric value to format
 * @param symbol - Currency symbol prefix (default: '$')
 * @returns Formatted currency string (e.g., "$1,234.5")
 */
export const formatCurrencySymbol = (value: number, symbol = "$"): string =>
  `${symbol}${value.toLocaleString()}`

/**
 * Symbols for the currencies svc-data cannot disambiguate: it serves a bare
 * "$" for every member of the dollar family alike. The display-currency
 * overlay puts two amounts side by side, and "S$4,200 ≈ $5,460" reads as
 * though nothing was converted — so these are spelled out locally.
 */
const CURRENCY_SYMBOLS: Record<string, string> = {
  NZD: "NZ$",
  SGD: "S$",
  AUD: "A$",
  CAD: "C$",
  USD: "$",
  GBP: "£",
  EUR: "€",
  JPY: "¥",
}

/**
 * Display symbol for a currency code.
 * @param currency - ISO currency code (e.g. "NZD")
 * @param backendSymbol - Symbol as served by svc-data, used for any currency
 *   the local map doesn't need to disambiguate (MYR, THB, …). The map still
 *   wins for the dollar family, where the backend's "$" is the problem.
 * @returns Symbol prefix (e.g. "NZ$")
 */
export const currencySymbolFor = (
  currency: string | undefined,
  backendSymbol?: string,
): string => (currency && CURRENCY_SYMBOLS[currency]) || backendSymbol || "$"

/**
 * Compact money, for headline figures and chart axes.
 *
 * Takes a currency code rather than assuming dollars: a plan held in SGD was
 * previously charted as "$2.14M", which reads as USD and understates the
 * number by a third. Magnitudes round to two significant-ish digits because
 * these are projections — "S$2.14M" claims precision the model doesn't have,
 * but it is the established scale on this surface, so keep 2dp at millions
 * and drop the decimal at thousands.
 *
 * @param value - Numeric value
 * @param currency - ISO currency code (e.g. "SGD"). Omit for a bare "$".
 * @returns Compact string (e.g. "S$2.14M", "NZ$180K", "£950")
 */
export const formatCompact = (value: number, currency?: string): string =>
  formatCompactSymbol(value, currencySymbolFor(currency))

/**
 * Compact money with a display symbol already in hand (e.g. a backend
 * `currency.symbol`). Same scale rules as {@link formatCompact}.
 *
 * @param value - Numeric value
 * @param symbol - Symbol prefix (e.g. "$", "RM")
 * @param millionDigits - Decimals at the millions scale (charts use 1)
 * @returns Compact string (e.g. "$2.14M", "-$5K", "$950")
 */
export const formatCompactSymbol = (
  value: number,
  symbol: string,
  millionDigits = 2,
): string => {
  const sign = value < 0 ? "-" : ""
  const abs = Math.abs(value)
  if (abs >= 1_000_000 || roundsIntoMillions(abs)) {
    return `${sign}${symbol}${(abs / 1_000_000).toFixed(millionDigits)}M`
  }
  if (abs >= 1_000) return `${sign}${symbol}${Math.round(abs / 1_000)}K`
  return `${sign}${symbol}${Math.round(abs).toLocaleString()}`
}

/**
 * True when rounding to whole thousands would read as "1000K".
 *
 * 999,999 / 1,000 is 999.999, which rounds to 1000 — so the naive form printed
 * "$1000K", a figure the reader has to divide by a thousand to understand.
 * Anything that rounds that far has reached the millions scale.
 */
const roundsIntoMillions = (abs: number): boolean =>
  abs >= 1_000 && Math.round(abs / 1_000) >= 1_000

/**
 * Compact money without the currency symbol — for chart axis ticks, where the
 * symbol repeats on every gridline and earns nothing.
 */
export const formatCompactBare = (value: number): string => {
  const sign = value < 0 ? "-" : ""
  const abs = Math.abs(value)
  if (abs >= 1_000_000 || roundsIntoMillions(abs)) {
    return `${sign}${(abs / 1_000_000).toFixed(1)}M`
  }
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}K`
  return `${sign}${Math.round(abs)}`
}

/**
 * Format a number with sign prefix for display.
 * @param value - Numeric value
 * @param fractionDigits - Number of decimal places (default: 2)
 * @returns Formatted string with sign (e.g., "+1,234.56" or "-1,234.56")
 */
export const formatSignedNumber = (
  value: number,
  fractionDigits = 2,
): string => {
  const formatted = formatCurrency(Math.abs(value), fractionDigits)
  return value >= 0 ? `+${formatted}` : `-${formatted}`
}

/**
 * Returns today's date as a YYYY-MM-DD string (ISO 8601 date part), in the
 * *local* calendar, not UTC.
 *
 * `toISOString()` would yield the UTC calendar date, which is a day behind for
 * zones ahead of UTC (Asia/Singapore, UTC+8, between 00:00 and 08:00 local) and
 * a day ahead for zones behind it. Callers use this to seed trade/price dates,
 * which the backend resolves against its own configured zone — so an off-by-one
 * lands the row on the wrong day.
 */
export const todayIso = (): string => localIsoDate(new Date())

/**
 * A date as YYYY-MM-DD by its *local* calendar fields. Use for dates derived
 * from "now" (e.g. a range ending today); `toISOString()` gives the UTC date.
 */
export const localIsoDate = (date: Date): string => {
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${date.getFullYear()}-${month}-${day}`
}

/**
 * Extracts a readable message from an unknown error value.
 * @param err - The caught error (any type)
 * @param fallback - Fallback string when err is not an Error instance
 */
export function toErrorMessage(
  err: unknown,
  fallback = "Unknown error",
): string {
  return err instanceof Error ? err.message : fallback
}

/**
 * Returns a Tailwind text-colour class for a gain/loss value.
 * Zero is treated as a gain (green). Grey for a figure that is not known.
 * @param value - Numeric gain/loss value, null when not known
 */
export function gainLossClass(value: number | null): string {
  if (value === null) return "text-gray-500"
  return value >= 0 ? "text-green-700" : "text-red-600"
}

/** `1 line`, `3 lines`: a count with its noun, singular only for one. */
export const countOf = (n: number, noun: string): string =>
  `${n} ${noun}${n === 1 ? "" : "s"}`

/**
 * The status colour of a figure where more is better: a gain above zero, a loss below,
 * and [flat] (no status) at zero or when not known. Pass a shortfall's negation where less is better.
 */
export const signClass = (
  value: number | null,
  flat = "text-gray-900",
): string => {
  if (value === null || value === 0) return flat
  return value > 0 ? "text-gain" : "text-loss"
}

/** {@link signClass} in the emerald and red of the holdings tables. */
export const signTone = (
  value: number | null | undefined,
  flat: string,
): string => {
  if (value == null || value === 0) return flat
  return value > 0 ? "text-emerald-700" : "text-red-600"
}

/** An exchange rate as quoted: four decimals. */
export const formatFxRate = (rate: number): string => rate.toFixed(4)

/** A MathInput value as text for string-backed state: empty stays "". */
export const amountOrBlank = (value: number | undefined): string =>
  value === undefined ? "" : String(value)

/** String-backed amount state as a MathInput value: "" stays blank. */
export const parseAmountOrBlank = (text: string): number | "" =>
  text === "" ? "" : parseFloat(text)

/** A whole number, or undefined when the field was emptied. */
export const roundOrUndefined = (
  value: number | undefined,
): number | undefined => (value === undefined ? undefined : Math.round(value))
