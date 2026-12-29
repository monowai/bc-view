import type { AssetRequest } from "types/beancounter"
import { ACCOUNT_CATEGORY } from "@utils/assets/assetUtils"
import { codeFromName } from "@lib/codeFromName"

/** The request that makes a bank account of the user's own, kept by a code from its name. */
export const newBankAccountRequest = (
  name: string,
  currency: string,
): AssetRequest => {
  const code = codeFromName(name, ACCOUNT_CATEGORY)
  return {
    data: {
      [code]: {
        market: "PRIVATE",
        code,
        name,
        currency,
        category: ACCOUNT_CATEGORY,
        owner: "", // svc-data makes it the caller's
      },
    },
  }
}
