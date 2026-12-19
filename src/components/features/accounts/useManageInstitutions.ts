import { useState } from "react"
import useSwr, { mutate as mutateCache } from "swr"
import type { AssetsWithoutInstitution } from "types/beancounter"
import {
  useInstitutions,
  type InstitutionsState,
} from "@components/features/accounts/useInstitutions"
import { assetsKey } from "@utils/api/client/assets"
import {
  assignInstitution,
  fetchMissingInstitutions,
  missingInstitutionsKey,
} from "@utils/api/client/institutions"
import { valuationsKey } from "@utils/api/client/valuations"
import {
  assignInstitutions,
  pickedCount,
  type AssignResult,
  type InstitutionPicks,
} from "@lib/assets/institutions"
import { toErrorMessage } from "@lib/formatters"

export interface ManageInstitutionsState {
  /** The shared catalogue and the user's own, and the changes made to them. */
  catalogue: InstitutionsState
  /** The assets svc-data lists with no institution; undefined until loaded. */
  missing: AssetsWithoutInstitution | undefined
  missingError: Error | undefined
  /** The institution picked for each of them, by asset id. */
  picks: InstitutionPicks
  pick: (assetId: string, institutionId: string) => void
  /** Something is picked and not yet saved. */
  hasPicks: boolean
  saving: boolean
  /** What the last Save of the picks did. */
  outcome: AssignResult | undefined
  save: () => Promise<void>
  /** Deletes one; its assets now have none, so that list is read again. */
  remove: (id: string) => Promise<void>
  /** A rename, merge, delete or shared add is running. */
  changing: boolean
  /** Why the last of those failed. */
  changeError: string | null
  /** Runs one of those; resolves to whether it worked. */
  change: (run: () => Promise<unknown>, fallback: string) => Promise<boolean>
}

/**
 * Everything the institutions page shows and does. It gathers svc-data's two
 * lists and what was picked, and hands Save to {@link assignInstitutions}; it
 * decides nothing itself.
 */
export function useManageInstitutions(): ManageInstitutionsState {
  const catalogue = useInstitutions()
  const missing = useSwr<AssetsWithoutInstitution, Error>(
    missingInstitutionsKey,
    fetchMissingInstitutions,
  )
  const [picks, setPicks] = useState<InstitutionPicks>({})
  const [saving, setSaving] = useState(false)
  const [outcome, setOutcome] = useState<AssignResult>()
  const [changing, setChanging] = useState(false)
  const [changeError, setChangeError] = useState<string | null>(null)

  // assignInstitutions never throws and each read settles, so `saving` clears.
  const save = async (): Promise<void> => {
    setSaving(true)
    const result = await assignInstitutions(
      missing.data?.assets ?? [],
      picks,
      assignInstitution,
    )
    // The assets given one leave the list, and their institution is now used.
    await Promise.allSettled([missing.mutate(), catalogue.reread()])
    void mutateCache(valuationsKey)
    void mutateCache(assetsKey)
    // What failed keeps its pick, to try again.
    setPicks((before) =>
      Object.fromEntries(
        Object.entries(before).filter(
          ([assetId]) => !result.assignedIds.includes(assetId),
        ),
      ),
    )
    setOutcome(result)
    setSaving(false)
  }

  const change = async (
    run: () => Promise<unknown>,
    fallback: string,
  ): Promise<boolean> => {
    setChanging(true)
    setChangeError(null)
    const failure = await run().then(
      () => null,
      (err: unknown) => toErrorMessage(err, fallback),
    )
    setChangeError(failure)
    setChanging(false)
    return failure === null
  }

  return {
    catalogue,
    missing: missing.data,
    missingError: missing.error,
    picks,
    pick: (assetId, institutionId) =>
      setPicks((before) => ({ ...before, [assetId]: institutionId })),
    hasPicks: pickedCount(picks) > 0,
    saving,
    outcome,
    save,
    remove: async (id) => {
      await catalogue.remove(id)
      await missing.mutate()
    },
    changing,
    changeError,
    change,
  }
}
