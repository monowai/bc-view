/**
 * Monthly pay dates on ISO `yyyy-MM-dd` strings. A payslip falls on its pay
 * day, or on the month's last day when the month is shorter. Mirrors svc-data's
 * `PayDates.onOrAfter`.
 */

/** `day` in month index `month` (0-based, may roll the year), clamped to that month. */
function payDateIn(year: number, month: number, day: number): string {
  // Day 0 of the month after is this month's last day.
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const date = new Date(Date.UTC(year, month, Math.min(day, lastDay)))
  return date.toISOString().slice(0, "yyyy-MM-dd".length)
}

/** The first pay date on `day` on or after `isoDate`: this month's, else next month's. */
export function payDateOnOrAfter(isoDate: string, day: number): string {
  const [year, month] = isoDate.split("-").map(Number)
  const thisMonth = payDateIn(year, month - 1, day)
  return thisMonth >= isoDate ? thisMonth : payDateIn(year, month, day)
}
