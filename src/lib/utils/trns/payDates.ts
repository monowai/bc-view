/**
 * Monthly pay dates for a recurring payslip, on ISO `yyyy-MM-dd` strings. A
 * payslip falls on its pay day, or on the month's last day when the month is
 * shorter; the pay day itself is kept, so a clamped February does not move
 * March. Mirrors svc-data's `PayDates`.
 */

/** The day of month of an ISO date; 0 when the date is empty or invalid. */
export const payDay = (isoDate: string): number =>
  Number(isoDate.split("-")[2]) || 0

/** `day` in month index `month` (0-based, may roll the year), clamped to that month. */
function payDateIn(year: number, month: number, day: number): string {
  // Day 0 of the month after is this month's last day.
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const date = new Date(Date.UTC(year, month, Math.min(day, lastDay)))
  return date.toISOString().slice(0, "yyyy-MM-dd".length)
}

/** The pay date in the month after `isoDate`, on `day` clamped to that month. */
export function nextPayDate(isoDate: string, day: number): string {
  const [year, month] = isoDate.split("-").map(Number)
  // `month` is 1-based, so as an index it is the following month.
  return payDateIn(year, month, day)
}

/**
 * The first pay date after `isoDate` on `day`, clamped to its month. A pay day
 * of `isoDate` itself goes to next month: that payslip may be entered by hand.
 */
export function firstPayDateAfter(isoDate: string, day: number): string {
  const [year, month] = isoDate.split("-").map(Number)
  const thisMonth = payDateIn(year, month - 1, day)
  return thisMonth > isoDate ? thisMonth : nextPayDate(isoDate, day)
}
