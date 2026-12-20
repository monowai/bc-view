import useSwr, { useSWRConfig, type KeyedMutator } from "swr"
import type { Institution } from "types/beancounter"
import {
  createInstitution,
  deleteInstitution,
  fetchInstitutions,
  institutionsKeyFor,
  isInstitutionsKey,
  mergeInstitution,
  missingInstitutionsKey,
  updateInstitution,
  type InstitutionChange,
} from "@utils/api/client/institutions"
import { valuationsKey } from "@utils/api/client/valuations"
import { assetsKey } from "@utils/api/client/assets"

export interface InstitutionsState {
  /** In svc-data's order, the user's used ones first; undefined until loaded. */
  institutions: Institution[] | undefined
  error: Error | undefined
  /**
   * Adds the user's own, or one to the shared catalogue when [shared] (an
   * admin's to do); svc-data may answer with one that has the name and country.
   */
  add: (name: string, country: string, shared?: boolean) => Promise<Institution>
  /** Changes its name, country or both; throws svc-data's reason on a clash. */
  update: (id: string, change: InstitutionChange) => Promise<void>
  remove: (id: string) => Promise<void>
  /** Moves the user's assets from [id] to [into] and deletes [id]. */
  merge: (id: string, into: string) => Promise<void>
  /** Reads the list again. */
  mutate: KeyedMutator<Institution[]>
}

/**
 * The institutions the signed-in user sees, shared and their own, and the
 * changes made to them. Given [country], svc-data lists that country's
 * straight after the used ones. Each change rereads every list, whatever
 * country it is ordered for, so each is always in svc-data's order; an edit,
 * merge or delete also rereads the valuations that name the institution, and
 * a merge or delete the assets that were held with it and the assets with none.
 */
export function useInstitutions(country?: string | null): InstitutionsState {
  // The cache this hook reads from, so other keys are reread in the same one.
  const { mutate: mutateCache } = useSWRConfig()
  const { data, error, mutate } = useSwr<Institution[], Error>(
    institutionsKeyFor(country),
    fetchInstitutions,
  )
  const rereadLists = async (): Promise<void> => {
    await mutateCache(isInstitutionsKey)
  }
  const afterChange = async (): Promise<void> => {
    await rereadLists()
    void mutateCache(valuationsKey)
  }
  return {
    institutions: data,
    error,
    add: async (name, country, shared = false) => {
      const created = await createInstitution(name, country, shared)
      await rereadLists()
      return created
    },
    update: async (id, change) => {
      await updateInstitution(id, change)
      await afterChange()
    },
    remove: async (id) => {
      await deleteInstitution(id)
      await afterChange()
      void mutateCache(assetsKey)
      void mutateCache(missingInstitutionsKey)
    },
    merge: async (id, into) => {
      await mergeInstitution(id, into)
      await afterChange()
      void mutateCache(assetsKey)
      void mutateCache(missingInstitutionsKey)
    },
    mutate,
  }
}
