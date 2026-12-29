import useSWR, { useSWRConfig } from "swr"
import type { AccountNumbersResponse } from "types/beancounter"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { accountNumbersKey, saveAccountNumber } from "@utils/api/client/assets"
import { throwIfFailed } from "@utils/api/client/request"

interface AccountNumbers {
  /** The bank's own number of each of the user's accounts that has one, by asset id; undefined until known. */
  numbers: Record<string, string> | undefined
  /** Keeps the account's number; blank takes it off. Throws ApiError when it was not kept. */
  save: (assetId: string, accountNumber: string) => Promise<void>
}

/** Reads the numbers only while [enabled]; one can be kept at any time. */
export function useAccountNumbers(enabled: boolean): AccountNumbers {
  const { data } = useSWR<AccountNumbersResponse>(
    enabled ? accountNumbersKey : null,
    simpleFetcher(accountNumbersKey),
  )
  const { mutate } = useSWRConfig()
  const save = async (
    assetId: string,
    accountNumber: string,
  ): Promise<void> => {
    await throwIfFailed(
      await saveAccountNumber(assetId, accountNumber),
      "The account number could not be saved.",
    )
    // Known at once; the read that follows is not waited for.
    void mutate(
      accountNumbersKey,
      (now?: AccountNumbersResponse) =>
        now && { data: { ...now.data, [assetId]: accountNumber.trim() } },
    )
  }
  return { numbers: data?.data, save }
}
