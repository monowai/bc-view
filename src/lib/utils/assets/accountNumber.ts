/** The same account however its number is printed: spaces and dashes tell nothing apart. */
export const sameAccountNumber = (a: string, b: string): boolean =>
  bare(a) === bare(b)

const bare = (number: string): string =>
  number.replace(/[\s-]/g, "").toUpperCase()
