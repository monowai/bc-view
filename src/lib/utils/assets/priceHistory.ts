/**
 * The rules of a fund's price history: which stored prices are listed, in
 * what order, and how far back they are asked for.
 */
import type { PricePoint } from "types/beancounter"
import { localIsoDate } from "@lib/formatters"

/** As many prices as fit the dialog in one view. */
export const PRICE_HISTORY_LIMIT = 24

/** How far back svc-data is asked for stored prices. */
const HISTORY_YEARS = 10

/** The latest prices, newest first, and how many there were in all. */
export function latestPrices(
  prices: PricePoint[],
  limit = PRICE_HISTORY_LIMIT,
): { shown: PricePoint[]; total: number } {
  const newestFirst = [...prices].sort((a, b) =>
    b.priceDate.localeCompare(a.priceDate),
  )
  return { shown: newestFirst.slice(0, limit), total: prices.length }
}

/** Says the list was cut short; null when every price is on show. */
export const shownPricesText = (shown: number, total: number): string | null =>
  total > shown ? `Showing the latest ${shown} of ${total} prices.` : null

/** The `yyyy-MM-dd` dates the history is read between, ending [today]. */
export function priceHistoryRange(today: string): { from: string; to: string } {
  const [year, month, day] = today.split("-").map(Number)
  return {
    from: localIsoDate(new Date(year - HISTORY_YEARS, month - 1, day)),
    to: today,
  }
}
