import useSWR, { useSWRConfig } from "swr"
import type { AccountNumbersResponse } from "types/beancounter"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { accountNumbersKey, saveAccountNumber } from "@utils/api/client/assets"
import { throwIfFailed } from "@utils/api/client/request"

interface AccountNumbers {
  /** The bank's own number of each of the user's accounts that has one, by asset id; undefined until known. */
  numbers: Record<string, string> | undefined
  /** They could not be read. */
  failed: boolean
  /** Keeps the account's number; blank takes it off. Throws ApiError when it was not kept. */
  save: (assetId: string, accountNumber: string) => Promise<void>
}

/** Reads the numbers only while [enabled]; one can be kept at any time. */
export function useAccountNumbers(enabled: boolean): AccountNumbers {
  const { data, error } = useSWR<AccountNumbersResponse>(
    enabled ? accountNumbersKey : null,
    simpleFetcher(accountNumbersKey),
  )
  const { mutate } = useSWRConfig()
  const save = async (
    assetId: string,
    accountNumber: string,
  ): Promise<void> => {
    const number = accountNumber.trim()
    await throwIfFailed(
      await saveAccountNumber(assetId, number),
      "The account number could not be saved.",
    )
    // Known at once; the read that follows is not waited for.
    void mutate(accountNumbersKey, (now?: AccountNumbersResponse) => {
      if (!now) return now
      const data = { ...now.data }
      if (number) data[assetId] = number
      else delete data[assetId]
      return { data }
    })
  }
  return { numbers: data?.data, failed: Boolean(error), save }
}
