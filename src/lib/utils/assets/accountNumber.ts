/** The same account however its number is printed: spaces and dashes tell nothing apart. */
export const sameAccountNumber = (a: string, b: string): boolean =>
  bare(a) === bare(b)

/** What a statement's [printed] number is to an account: to "keep" with it, as it has none, the "same", or "other". */
export const numberCheck = (
  printed: string,
  kept: string | undefined,
): "keep" | "same" | "other" => {
  if (!kept) return "keep"
  return sameAccountNumber(printed, kept) ? "same" : "other"
}

const bare = (number: string): string =>
  number.replace(/[\s-]/g, "").toUpperCase()
