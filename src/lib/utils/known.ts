/**
 * Arithmetic on figures that may not be known. A holding without a price, and
 * every total, weight and share that needs it, arrives as null: not known,
 * which is never 0.
 *
 * A sum here with a part that is not known is not known either, so it never
 * silently leaves something out. A total of holdings is that of their known
 * part, and names the rest: see `leftOut.ts`. Where the known parts are drawn
 * on their own, {@link notDrawnNote} names the ones that are not.
 */

/** The sum of two figures: not known when either is not. */
export const addKnown = (a: number | null, b: number | null): number | null =>
  a === null || b === null ? null : a + b

/** The sum of figures: not known when any of them is not. */
export const sumKnown = (figures: (number | null)[]): number | null =>
  figures.reduce(addKnown, 0)

/** `whole` less `part`: not known when either is not. */
export const lessKnown = (
  whole: number | null,
  part: number | null,
): number | null => (whole === null || part === null ? null : whole - part)

/**
 * `part` as a fraction of `whole`: null when either is not known, and when the
 * whole is zero or less, as nothing is a share of that.
 */
export const partOf = (
  part: number | null,
  whole: number | null,
): number | null => {
  if (part === null || whole === null) return null
  return whole > 0 ? part / whole : null
}

/** `figure` times `factor`: not known when either is not. */
export const timesKnown = (
  figure: number | null,
  factor: number | null,
): number | null =>
  figure === null || factor === null ? null : figure * factor

/** {@link partOf} in percent. */
export const percentOf = (
  part: number | null,
  whole: number | null,
): number | null => timesKnown(partOf(part, whole), 100)

/** Orders two figures; one that is not known is last in either direction. */
export const compareKnown = (
  a: number | null,
  b: number | null,
  direction: "asc" | "desc",
): number => {
  if (a === null || b === null) return Number(a === null) - Number(b === null)
  return direction === "asc" ? a - b : b - a
}

/** The items a chart of areas can draw: known, and above zero. */
export const drawable = <T extends { value: number | null }>(items: T[]): T[] =>
  items.filter(({ value }) => value !== null && value > 0)

/** What such a chart says of the items it cannot draw; null when none is. */
export function notDrawnNote(
  items: { label: string; value: number | null }[],
): string | null {
  const naming = (
    reason: string,
    left: (value: number | null) => boolean,
  ): string[] => {
    const labels = items.filter((i) => left(i.value)).map((i) => i.label)
    return labels.length === 0
      ? []
      : [`${reason}, so not drawn: ${labels.join(", ")}`]
  }
  const notes = [
    ...naming("Value not known", (value) => value === null),
    ...naming("Below zero", (value) => value !== null && value < 0),
  ]
  return notes.length === 0 ? null : notes.join(". ")
}
