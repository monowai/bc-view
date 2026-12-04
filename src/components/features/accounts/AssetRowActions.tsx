import React from "react"
import { Asset } from "types/beancounter"

/** The dialogs an asset's own category opens. */
export interface CategoryActions {
  onSetPrice: (asset: Asset) => void
  onSetBalances: (asset: Asset) => void
  onSetBalance: (asset: Asset) => void
}

interface AssetRowActionsProps {
  asset: Asset
  onEdit: (asset: Asset) => void
  onDelete: (asset: Asset) => void
  /** Given, the row also offers its category's action: Set Balances, Set Balance or Set Price. */
  categoryActions?: CategoryActions
  className?: string
}

/** Per-asset actions, shared by the asset tables and the mobile card. */
export default function AssetRowActions({
  asset,
  onEdit,
  onDelete,
  categoryActions,
  className = "flex justify-end gap-4 font-medium",
}: AssetRowActionsProps): React.ReactElement {
  return (
    <div className={className}>
      {categoryActions && (
        <CategoryAction asset={asset} actions={categoryActions} />
      )}
      <button
        type="button"
        onClick={() => onEdit(asset)}
        className="text-indigo-600 hover:text-indigo-900"
      >
        <i className="fas fa-edit mr-1"></i>
        {"Edit"}
      </button>
      <button
        type="button"
        onClick={() => onDelete(asset)}
        className="text-red-600 hover:text-red-900"
      >
        <i className="fas fa-trash mr-1"></i>
        {"Delete"}
      </button>
    </div>
  )
}

function CategoryAction({
  asset,
  actions,
}: {
  asset: Asset
  actions: CategoryActions
}): React.ReactElement {
  switch (asset.assetCategory?.id) {
    case "ACCOUNT":
      return (
        <button
          type="button"
          onClick={() => actions.onSetBalances(asset)}
          className="text-purple-600 hover:text-purple-900"
        >
          <i className="fas fa-balance-scale mr-1"></i>
          {"Set Balances"}
        </button>
      )
    case "POLICY":
      return (
        <button
          type="button"
          onClick={() => actions.onSetBalance(asset)}
          className="text-amber-700 hover:text-amber-900"
        >
          <i className="fas fa-piggy-bank mr-1"></i>
          {"Set Balance"}
        </button>
      )
    default:
      return (
        <button
          type="button"
          onClick={() => actions.onSetPrice(asset)}
          className="text-green-700 hover:text-green-900"
        >
          <i className="fas fa-dollar-sign mr-1"></i>
          {"Set Price"}
        </button>
      )
  }
}
