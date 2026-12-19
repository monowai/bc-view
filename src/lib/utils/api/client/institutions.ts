/**
 * Browser-side calls for institutions (`/api/institutions`, svc-data): the
 * banks and fund houses the signed-in user's accounts and funds are held
 * with, from the shared catalogue or added by the user for themselves.
 *
 * `institutionsKey` doubles as the SWR cache key, read with
 * {@link fetchInstitutions}. Each call returns what svc-data sent, out of its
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

export async function fetchInstitutions(): Promise<Institution[]> {
  return dataOrThrow(
    await fetch(institutionsKey),
    "Failed to load institutions",
  )
}

/**
 * Adds an institution by name, the caller's own unless [shared], which is an
 * admin's to ask for. svc-data answers with the shared one, or the caller's
 * existing one, when the name is already taken: that is no failure.
 */
export async function createInstitution(
  name: string,
  shared = false,
): Promise<Institution> {
  return dataOrThrow(
    await fetch(institutionsKey, jsonInit("POST", { name, shared })),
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

export async function renameInstitution(
  id: string,
  name: string,
): Promise<Institution> {
  return dataOrThrow(
    await fetch(institutionUrl(id), jsonInit("PATCH", { name })),
    "Failed to rename the institution",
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
