import React from "react"
import useSWR from "swr"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { assetBrokersKey } from "@utils/api/client/assets"
import { Asset, AssetBrokerHoldingsResponse } from "types/beancounter"
import { formatQuantity } from "@lib/formatters"
import Dialog from "@components/ui/Dialog"
import Spinner from "@components/ui/Spinner"

interface AssetBrokersPopupProps {
  asset: Asset
  /** The proposed trn's portfolio: its quantity at each brokerage is shown. */
  portfolioId: string
  onClose: () => void
}

/**
 * Which brokerage accounts hold an asset, and how much: the reviewer's check
 * on where a proposed dividend should be paid.
 */
export default function AssetBrokersPopup({
  asset,
  portfolioId,
  onClose,
}: AssetBrokersPopupProps): React.ReactElement {
  const key = assetBrokersKey(asset.id)
  const { data, error, isLoading } = useSWR<AssetBrokerHoldingsResponse>(
    key,
    simpleFetcher(key),
  )
  const holdings = data?.data || []

  return (
    <Dialog title={`${asset.displayCode} holdings`} onClose={onClose}>
      {isLoading ? (
        <div className="p-4 text-center text-gray-500">
          <Spinner className="mr-2" />
          {"Loading..."}
        </div>
      ) : error ? (
        <p className="p-4 text-center text-red-600">
          {"Could not load brokerage holdings"}
        </p>
      ) : holdings.length === 0 ? (
        <p className="p-4 text-center text-gray-500">
          {"This asset is not held at any brokerage account"}
        </p>
      ) : (
        <table className="min-w-full divide-y divide-gray-200 text-sm">
          <thead>
            <tr className="text-xs font-medium uppercase text-gray-500">
              <th className="px-3 py-2 text-left">{"Account"}</th>
              <th className="px-3 py-2 text-right">{"This portfolio"}</th>
              <th className="px-3 py-2 text-right">{"All portfolios"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {holdings.map((abh) => {
              const inPortfolio = (abh.holding.portfolioGroups || []).find(
                (pg) => pg.portfolioId === portfolioId,
              )
              return (
                <tr key={abh.brokerId}>
                  <td className="px-3 py-2 font-medium">{abh.brokerName}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {inPortfolio ? formatQuantity(inPortfolio.quantity) : "-"}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-gray-600">
                    {formatQuantity(abh.holding.quantity)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </Dialog>
  )
}
