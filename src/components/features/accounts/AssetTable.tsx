import React from "react"
import { Asset } from "types/beancounter"
import { compareByName, getAssetCurrency } from "@lib/assets/assetUtils"
import { categoryLabel } from "@components/features/accounts/accountTypes"
import AssetRowActions from "@components/features/accounts/AssetRowActions"
import EmptyState from "@components/ui/EmptyState"
import NotInUseBadge from "@components/features/accounts/NotInUseBadge"
import InstitutionHint from "@components/features/accounts/InstitutionHint"

interface AssetTableProps {
  accounts: Asset[]
  onEdit: (asset: Asset) => void
  onDelete: (asset: Asset) => void
  onSetPrice: (asset: Asset) => void
  onSetBalances: (asset: Asset) => void
  onSetBalance: (asset: Asset) => void
  emptyMessage?: string
}

const AssetTable: React.FC<AssetTableProps> = ({
  accounts,
  onEdit,
  onDelete,
  onSetPrice,
  onSetBalances,
  onSetBalance,
  emptyMessage,
}) => {
  if (accounts.length === 0) {
    return (
      <EmptyState
        title={emptyMessage || "You have no custom assets."}
        description={"Click Add Asset to create one."}
      />
    )
  }

  const sorted = [...accounts].sort(compareByName)
  const actionsFor = (
    account: Asset,
    className?: string,
  ): React.ReactElement => (
    <AssetRowActions
      asset={account}
      onEdit={onEdit}
      onDelete={onDelete}
      categoryActions={{ onSetPrice, onSetBalances, onSetBalance }}
      className={className}
    />
  )

  return (
    <>
      {/* Mobile card layout */}
      <div className="sm:hidden space-y-3">
        {sorted.map((account) => (
          <div
            key={account.id}
            className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm"
          >
            <div className="flex items-baseline gap-2 mb-2">
              <span className="font-semibold text-gray-900">
                {account.displayCode}
              </span>
              <span className="text-sm text-gray-500 truncate">
                {account.name}
              </span>
            </div>
            <div className="flex gap-2 mb-3">
              <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
                {categoryLabel(account)}
              </span>
              <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
                {getAssetCurrency(account) || "-"}
              </span>
              <NotInUseBadge asset={account} />
              <InstitutionHint asset={account} onEdit={onEdit} />
            </div>
            {actionsFor(account, "flex gap-3 text-sm font-medium")}
          </div>
        ))}
      </div>

      {/* Desktop table */}
      <div className="hidden sm:block">
        <div className="bg-white shadow rounded-lg overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {"Code"}
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {"Name"}
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {"Type"}
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {"Currency"}
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {"Actions"}
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {sorted.map((account) => (
                <tr key={account.id}>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                    {account.displayCode}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {account.name}
                    <NotInUseBadge asset={account} />
                    <InstitutionHint asset={account} onEdit={onEdit} />
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {categoryLabel(account)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {getAssetCurrency(account) || "-"}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                    {actionsFor(account)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

export default AssetTable
