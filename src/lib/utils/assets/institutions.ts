/** How an institution is named. */

/** Names the choice of no institution, and heads the assets held with none. */
export const NO_INSTITUTION = "No institution"

/** A name fit to save: trimmed, or null when nothing is left. */
export const cleanInstitutionName = (name: string): string | null =>
  name.trim() || null
