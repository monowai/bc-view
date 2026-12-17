/**
 * The "revalue assets every N days" preference: how long a bank balance or
 * fund price stands before svc-data flags it as due. svc-data applies the
 * window; this only checks what the user typed before it is sent.
 */

/** svc-data's window when the user has set none. Shown as a hint only. */
export const VALUATION_STALE_DAYS_DEFAULT = 30

const MIN_DAYS = 1
const MAX_DAYS = 365

export type StaleDaysToSave =
  { ok: true; value: number | undefined } | { ok: false; error: string }

/**
 * The `valuationStaleDays` to send for what was typed: a whole number of days
 * in range, or undefined for a blank, which leaves the window as svc-data has
 * it. Anything else is refused.
 */
export function staleDaysToSave(days: number | ""): StaleDaysToSave {
  if (days === "") return { ok: true, value: undefined }
  if (Number.isInteger(days) && days >= MIN_DAYS && days <= MAX_DAYS)
    return { ok: true, value: days }
  return {
    ok: false,
    error: `Revalue assets every ${MIN_DAYS} to ${MAX_DAYS} days`,
  }
}

export const STALE_DAYS_RANGE = { min: MIN_DAYS, max: MAX_DAYS } as const
