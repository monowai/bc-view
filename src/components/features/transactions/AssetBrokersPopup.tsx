import React from "react"
import { Asset, AssetBrokerHolding } from "types/beancounter"
import { useAssetBrokerHoldings } from "@utils/assets/useAssetBrokerHoldings"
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
  const { data, error, isLoading } = useAssetBrokerHoldings(asset.id)
  const holdings = data?.data || []

  return (
    <Dialog title={`${asset.displayCode} holdings`} onClose={onClose}>
      {isLoading ? (
        <div className="p-4 text-center text-gray-500">
          <Spinner className="mr-2" />
          {"Loading..."}
        </div>
      ) : error ? (
        <Message text="Could not load brokerage holdings" tone="text-red-600" />
      ) : holdings.length === 0 ? (
        <Message
          text="This asset is not held at any brokerage account"
          tone="text-gray-500"
        />
      ) : (
        <HoldingsTable holdings={holdings} portfolioId={portfolioId} />
      )}
    </Dialog>
  )
}

function Message({
  text,
  tone,
}: {
  text: string
  tone: string
}): React.ReactElement {
  return <p className={`p-4 text-center ${tone}`}>{text}</p>
}

function HoldingsTable({
  holdings,
  portfolioId,
}: {
  holdings: AssetBrokerHolding[]
  portfolioId: string
}): React.ReactElement {
  return (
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
  )
}
