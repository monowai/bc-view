/**
 * Browser-side calls for institutions (`/api/institutions`, svc-data): the
 * banks and fund houses the signed-in user's accounts and funds are held
 * with, from the shared catalogue or added by the user for themselves.
 *
 * `institutionsKey`, and {@link institutionsKeyFor} a country, double as SWR
 * cache keys, read with {@link fetchInstitutions}. Each call returns what svc-data sent, out of its
 * envelope, or throws `ApiError` with the server's reason.
 */
import type {
  AssetWithoutInstitution,
  AssetsWithoutInstitution,
  Institution,
} from "types/beancounter"
import { updateAsset } from "@utils/api/client/assets"
import { dataOrThrow, jsonInit, throwIfFailed } from "@utils/api/client/request"

export const institutionsKey = "/api/institutions"
export const missingInstitutionsKey = "/api/assets/institutions/missing"

const institutionUrl = (id: string): string =>
  `${institutionsKey}/${encodeURIComponent(id)}`

/**
 * The list with [country] (ISO alpha-2) straight after the used ones; the
 * default order for none. One key per country, so every asset in a country
 * shares one read.
 */
export const institutionsKeyFor = (
  country: string | null | undefined,
): string =>
  country
    ? `${institutionsKey}?country=${encodeURIComponent(country)}`
    : institutionsKey

/** Whether [key] is one of the lists, in any country's order. */
export const isInstitutionsKey = (key: unknown): boolean =>
  key === institutionsKey ||
  (typeof key === "string" && key.startsWith(`${institutionsKey}?`))

/** Reads the list at [key], one {@link institutionsKeyFor} gave. */
export async function fetchInstitutions(
  key: string = institutionsKey,
): Promise<Institution[]> {
  return dataOrThrow(await fetch(key), "Failed to load institutions")
}

/**
 * Adds an institution by name and country (ISO alpha-2), the caller's own
 * unless [shared], which is an admin's to ask for. svc-data answers with the
 * existing one, shared or the caller's, when the name and country are already
 * taken: that is no failure.
 */
export async function createInstitution(
  name: string,
  country: string,
  shared = false,
): Promise<Institution> {
  return dataOrThrow(
    await fetch(institutionsKey, jsonInit("POST", { name, country, shared })),
    "Failed to add the institution",
  )
}

/**
 * Moves the caller's assets from [id] to [into] and deletes [id]. Resolves to
 * the institution merged into.
 */
export async function mergeInstitution(
  id: string,
  into: string,
): Promise<Institution> {
  return dataOrThrow(
    await fetch(`${institutionUrl(id)}/merge`, jsonInit("POST", { into })),
    "Failed to merge the institution",
  )
}

/** The caller's assets that take an institution and have none. */
export async function fetchMissingInstitutions(): Promise<AssetsWithoutInstitution> {
  return dataOrThrow(
    await fetch(missingInstitutionsKey),
    "Failed to load the assets without an institution",
  )
}

/** What an edit changes; a field left out is kept. */
export interface InstitutionChange {
  name?: string
  country?: string
}

/**
 * Changes its name, country or both. svc-data refuses, with a 400 and its
 * reason, a name and country another institution already has.
 */
export async function updateInstitution(
  id: string,
  change: InstitutionChange,
): Promise<Institution> {
  return dataOrThrow(
    await fetch(institutionUrl(id), jsonInit("PATCH", change)),
    "Failed to change the institution",
  )
}

/** Deletes it; svc-data leaves its accounts and funds with no institution. */
export async function deleteInstitution(id: string): Promise<void> {
  await throwIfFailed(
    await fetch(institutionUrl(id), { method: "DELETE" }),
    "Failed to delete the institution",
  )
}

/**
 * Gives [asset] the institution, through the asset update its editor uses:
 * the asset's own code, name, currency and category go back as they came, and
 * nothing else it carries is sent.
 */
export async function assignInstitution(
  { assetId, code, name, category, currency }: AssetWithoutInstitution,
  institutionId: string,
): Promise<void> {
  await throwIfFailed(
    await updateAsset(assetId, {
      market: "PRIVATE",
      code,
      name,
      category,
      currency,
      institutionId,
    }),
    "Failed to update the asset",
  )
}
