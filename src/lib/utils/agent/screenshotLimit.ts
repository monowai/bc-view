/** The largest file svc-agent reads, screenshot or statement: its `ReadGate.MAX_BYTES`. */
export const MAX_READ_BYTES = 8 * 1024 * 1024

/** The largest screenshot svc-agent reads. */
export const MAX_SCREENSHOT_BYTES = MAX_READ_BYTES

/** What the user is told when a screenshot is larger than that. */
export const SCREENSHOT_TOO_LARGE =
  "That image is larger than 8 MB. Crop it or save a smaller copy, then try again."

/** What the user is told when a statement is larger than that. */
export const STATEMENT_TOO_LARGE =
  "That statement is larger than 8 MB. Save a smaller copy, or only the pages with transactions, then try again."
