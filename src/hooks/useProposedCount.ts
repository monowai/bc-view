import useSwr from "swr"
import { fetcher } from "@utils/api/fetchHelper"
import { useRegistration } from "@contexts/RegistrationContext"
import { proposedCountKeyFor } from "@utils/api/client/trns"

interface ProposedCountResponse {
  count: number
}

/**
 * Count of proposed transactions waiting for the user's review, undefined
 * until it is known. The header bell and the nav's To Review entry share one
 * SWR key and one request. With `excludeProvider` that provider's
 * transactions are left out: the home page asks about payslips on their own.
 */
export function useProposedCountResult(excludeProvider?: string): {
  count: number | undefined
  error: Error | undefined
} {
  const { isRegistered } = useRegistration()
  const { data, error } = useSwr<ProposedCountResponse, Error>(
    isRegistered ? proposedCountKeyFor(excludeProvider) : null,
    fetcher,
    {
      refreshInterval: 120_000, // proposed trns arrive via corporate action flow
      revalidateOnFocus: true,
      dedupingInterval: 30_000,
    },
  )
  return { count: data?.count, error }
}

/** The count for a badge: zero until the user is registered or while unknown. */
export function useProposedCount(): number {
  return useProposedCountResult().count ?? 0
}
