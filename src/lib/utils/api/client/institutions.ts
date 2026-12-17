/**
 * Browser-side calls for the signed-in user's institutions
 * (`/api/institutions`, svc-data): the banks and fund houses their accounts
 * and funds are held with.
 *
 * `institutionsKey` doubles as the SWR cache key, read with
 * {@link fetchInstitutions}. Each call returns what svc-data sent, out of its
 * envelope, or throws `ApiError` with the server's reason.
 */
import type { Institution } from "types/beancounter"
import { dataOrThrow, jsonInit, throwIfFailed } from "@utils/api/client/request"

export const institutionsKey = "/api/institutions"

const institutionUrl = (id: string): string =>
  `${institutionsKey}/${encodeURIComponent(id)}`

export async function fetchInstitutions(): Promise<Institution[]> {
  return dataOrThrow(
    await fetch(institutionsKey),
    "Failed to load institutions",
  )
}

export async function createInstitution(name: string): Promise<Institution> {
  return dataOrThrow(
    await fetch(institutionsKey, jsonInit("POST", { name })),
    "Failed to add the institution",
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
