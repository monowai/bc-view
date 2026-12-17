/** The rules for placing an asset with an institution, and naming one. */
import type { AssetCategoryId } from "types/beancounter"

const WITH_INSTITUTION: readonly string[] = [
  "ACCOUNT",
  "MUTUAL FUND",
] satisfies AssetCategoryId[]

/** Bank accounts and mutual funds are held with an institution; nothing else is. */
export const takesInstitution = (category: string): boolean =>
  WITH_INSTITUTION.includes(category)

/**
 * The `institutionId` to send when an asset is saved: the chosen id, or an
 * empty string to clear it. Undefined, which svc-data reads as "leave it as it
 * is", for a category that has no institution.
 */
export const institutionInput = (
  category: string,
  selectedId: string,
): string | undefined => (takesInstitution(category) ? selectedId : undefined)

/** A name fit to save: trimmed, or null when nothing is left. */
export const cleanInstitutionName = (name: string): string | null =>
  name.trim() || null
