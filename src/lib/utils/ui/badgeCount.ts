/** Counts above this read as "99+" so a badge never outgrows its pill. */
const BADGE_COUNT_CAP = 99

/** The text a notification badge shows for a count. */
export function badgeCount(count: number): string {
  return count > BADGE_COUNT_CAP ? `${BADGE_COUNT_CAP}+` : String(count)
}
