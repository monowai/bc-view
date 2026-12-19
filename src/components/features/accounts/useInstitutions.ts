import useSwr, { mutate as mutateCache } from "swr"
import type { Institution } from "types/beancounter"
import {
  createInstitution,
  deleteInstitution,
  fetchInstitutions,
  institutionsKey,
  renameInstitution,
} from "@utils/api/client/institutions"
import { valuationsKey } from "@utils/api/client/valuations"
import { assetsKey } from "@utils/api/client/assets"

export interface InstitutionsState {
  /** In svc-data's order, the user's used ones first; undefined until loaded. */
  institutions: Institution[] | undefined
  error: Error | undefined
  add: (name: string) => Promise<Institution>
  rename: (id: string, name: string) => Promise<void>
  remove: (id: string) => Promise<void>
}

/**
 * The institutions the signed-in user sees, shared and their own, and the
 * changes made to them. Each change
 * rereads the list, so it is always in svc-data's order; a rename or delete also rereads the valuations that name
 * the institution, and a delete the assets that were held with it.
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
    rename: async (id, name) => {
      await renameInstitution(id, name)
      await afterChange()
    },
    remove: async (id) => {
      await deleteInstitution(id)
      await afterChange()
      void mutateCache(assetsKey)
    },
  }
}
