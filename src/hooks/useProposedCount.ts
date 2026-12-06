import useSwr from "swr"
import { fetcher } from "@utils/api/fetchHelper"
import { useRegistration } from "@contexts/RegistrationContext"
import { proposedCountKey } from "@utils/api/client/trns"

interface ProposedCountResponse {
  count: number
}

/**
 * Count of proposed transactions waiting for the user's review. Shared by the
 * header bell and the nav's To Review entry: one SWR key, one request.
 * Zero until the user is registered or while the count is unknown.
 */
export function useProposedCount(): number {
  const { isRegistered } = useRegistration()
  const { data } = useSwr<ProposedCountResponse>(
    isRegistered ? proposedCountKey : null,
    fetcher,
    {
      refreshInterval: 120_000, // proposed trns arrive via corporate action flow
      revalidateOnFocus: true,
      dedupingInterval: 30_000,
    },
  )
  return data?.count ?? 0
}
