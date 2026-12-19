/**
 * Whether a form holds something other than what it opened with. Compared by
 * value, so a field typed into and put back is no change; an absent field and
 * an undefined one read alike.
 */
export const formChanged = (opened: unknown, current: unknown): boolean =>
  JSON.stringify(opened) !== JSON.stringify(current)
