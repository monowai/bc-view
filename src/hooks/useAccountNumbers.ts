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

export function useAccountNumbers(): AccountNumbers {
  const { data } = useSWR<AccountNumbersResponse>(
    accountNumbersKey,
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
    await mutate(accountNumbersKey)
  }
  return { numbers: data?.data, save }
}
