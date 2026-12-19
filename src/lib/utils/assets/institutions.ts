/** How an institution is named, and how the picker lists them. */
import type { Institution } from "types/beancounter"

/** Names the choice of no institution. */
export const NO_INSTITUTION = "No institution"

/** A name fit to save: trimmed, or null when nothing is left. */
export const cleanInstitutionName = (name: string): string | null =>
  name.trim() || null

/** The picker's two lists. */
export interface InstitutionChoices {
  /** Those one of the user's assets already names. */
  used: Institution[]
  others: Institution[]
}

/**
 * The institutions under the picker's two headings, each in the order
 * svc-data sent: it puts the used ones first, most recently valued leading.
 * Nothing is sorted here.
 */
export const institutionChoices = (
  institutions: Institution[],
): InstitutionChoices => ({
  used: institutions.filter((i) => i.used),
  others: institutions.filter((i) => !i.used),
})

/** An institution among all of them: the user's own is marked as theirs. */
export const choiceLabel = (institution: Institution): string =>
  institution.shared ? institution.name : `${institution.name} (yours)`
