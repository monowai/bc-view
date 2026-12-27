import { formatCurrency, formatDate } from "@utils/formatters"

/** `-SGD 1,200.00`: an amount in the statement's own currency. */
export const money = (n: number, currency: string): string =>
  `${n < 0 ? "-" : ""}${currency} ${formatCurrency(Math.abs(n))}`

/** `2 Nov`; "No date" for a line the reader could not date. */
export const shortDate = (iso: string | null): string =>
  iso ? formatDate(iso, { day: "numeric", month: "short" }) : "No date"
