/** The rules for placing an asset with an institution, and naming one. */
import { isUserValued } from "@lib/assets/userValued"

/** Names the choice of no institution, and heads the assets held with none. */
export const NO_INSTITUTION = "No institution"

/**
 * The `institutionId` to send when an asset is saved: the chosen id, or an
 * empty string to clear it. Undefined, which svc-data reads as "leave it as it
 * is", for a category the user does not value by hand: only those are held
 * with an institution.
 */
export const institutionInput = (
  category: string,
  selectedId: string,
): string | undefined => (isUserValued(category) ? selectedId : undefined)

/** A name fit to save: trimmed, or null when nothing is left. */
export const cleanInstitutionName = (name: string): string | null =>
  name.trim() || null
