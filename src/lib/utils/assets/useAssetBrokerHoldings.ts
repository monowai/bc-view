import useSWR, { SWRResponse } from "swr"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { assetBrokersKey } from "@utils/api/client/assets"
import { AssetBrokerHoldingsResponse } from "types/beancounter"

/** The brokerage accounts that hold an asset, across the owner's portfolios. */
export function useAssetBrokerHoldings(
  assetId: string,
): SWRResponse<AssetBrokerHoldingsResponse> {
  const key = assetBrokersKey(assetId)
  return useSWR<AssetBrokerHoldingsResponse>(key, simpleFetcher(key))
}
