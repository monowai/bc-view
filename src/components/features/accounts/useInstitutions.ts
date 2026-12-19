import useSwr, { useSWRConfig, type KeyedMutator } from "swr"
import type { Institution } from "types/beancounter"
import {
  createInstitution,
  deleteInstitution,
  fetchInstitutions,
  institutionsKey,
  mergeInstitution,
  missingInstitutionsKey,
  renameInstitution,
} from "@utils/api/client/institutions"
import { valuationsKey } from "@utils/api/client/valuations"
import { assetsKey } from "@utils/api/client/assets"

export interface InstitutionsState {
  /** In svc-data's order, the user's used ones first; undefined until loaded. */
  institutions: Institution[] | undefined
  error: Error | undefined
  /**
   * Adds the user's own, or one to the shared catalogue when [shared] (an
   * admin's to do); svc-data may answer with one that has the name.
   */
  add: (name: string, shared?: boolean) => Promise<Institution>
  rename: (id: string, name: string) => Promise<void>
  remove: (id: string) => Promise<void>
  /** Moves the user's assets from [id] to [into] and deletes [id]. */
  merge: (id: string, into: string) => Promise<void>
  /** Reads the list again. */
  mutate: KeyedMutator<Institution[]>
}

/**
 * The institutions the signed-in user sees, shared and their own, and the
 * changes made to them. Each change
 * rereads the list, so it is always in svc-data's order; a rename, merge or
 * delete also rereads the valuations that name the institution, and a merge or
 * delete the assets that were held with it and the assets with none.
 */
export function useInstitutions(): InstitutionsState {
  // The cache this hook reads from, so other keys are reread in the same one.
  const { mutate: mutateCache } = useSWRConfig()
  const { data, error, mutate } = useSwr<Institution[], Error>(
    institutionsKey,
    fetchInstitutions,
  )
  const afterChange = async (): Promise<void> => {
    await mutate()
    void mutateCache(valuationsKey)
  }
  return {
    institutions: data,
    error,
    add: async (name, shared = false) => {
      const created = await createInstitution(name, shared)
      await mutate()
      return created
    },
    rename: async (id, name) => {
      await renameInstitution(id, name)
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
