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
import { compareByName } from "@lib/assets/assetUtils"

export interface InstitutionsState {
  /** By name; undefined until loaded. */
  institutions: Institution[] | undefined
  error: Error | undefined
  add: (name: string) => Promise<Institution>
  rename: (id: string, name: string) => Promise<void>
  remove: (id: string) => Promise<void>
}

/**
 * The signed-in user's institutions and the changes made to them. Each change
 * rereads the list; a rename or delete also rereads the valuations that name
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
    institutions: data ? [...data].sort(compareByName) : undefined,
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
