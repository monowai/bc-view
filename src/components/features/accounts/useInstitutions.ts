import useSwr, { mutate as mutateCache } from "swr"
import type { Institution } from "types/beancounter"
import {
  createInstitution,
  deleteInstitution,
  fetchInstitutions,
  institutionsKey,
  mergeInstitution,
  renameInstitution,
} from "@utils/api/client/institutions"
import { valuationsKey } from "@utils/api/client/valuations"
import { assetsKey } from "@utils/api/client/assets"

export interface InstitutionsState {
  /** In svc-data's order, the user's used ones first; undefined until loaded. */
  institutions: Institution[] | undefined
  error: Error | undefined
  /** Adds the user's own; svc-data may answer with one that has the name. */
  add: (name: string) => Promise<Institution>
  /** Adds one to the shared catalogue: an admin's to do. */
  addShared: (name: string) => Promise<Institution>
  rename: (id: string, name: string) => Promise<void>
  remove: (id: string) => Promise<void>
  /** Moves the user's assets from [id] to [into] and deletes [id]. */
  merge: (id: string, into: string) => Promise<void>
  reread: () => Promise<unknown>
}

/**
 * The institutions the signed-in user sees, shared and their own, and the
 * changes made to them. Each change
 * rereads the list, so it is always in svc-data's order; a rename, merge or
 * delete also rereads the valuations that name the institution, and a delete
 * the assets that were held with it. Whoever lists the assets with none
 * rereads that list after a delete.
 */
export function useInstitutions(): InstitutionsState {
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
    add: async (name) => {
      const created = await createInstitution(name)
      await mutate()
      return created
    },
    addShared: async (name) => {
      const created = await createInstitution(name, true)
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
    },
    merge: async (id, into) => {
      await mergeInstitution(id, into)
      await afterChange()
      void mutateCache(assetsKey)
    },
    reread: () => mutate(),
  }
}
