import React, { useEffect } from "react"
import { Asset } from "types/beancounter"
import EmptyState from "@components/ui/EmptyState"
import InactiveBadge from "@components/features/accounts/InactiveBadge"
import InstitutionHint from "@components/features/accounts/InstitutionHint"
import AssetRowActions from "@components/features/accounts/AssetRowActions"
import {
  BulkSaveBar,
  PriceInputCells,
} from "@components/features/accounts/BulkEditParts"
import { compareByName, getAssetCurrency } from "@lib/assets/assetUtils"
import { formatPrice } from "@lib/formatters"
import {
  savePriceChanges,
  usePriceEdits,
  useStoredPrices,
} from "@lib/assets/priceChanges"
import { useBulkSave } from "@hooks/useBulkSave"

interface MutualFundPriceTableProps {
  funds: Asset[]
  onEdit: (asset: Asset) => void
  onDelete: (asset: Asset) => void
  /** Told how many unsaved changes the table holds, whenever that changes. */
  onDirtyChange?: (count: number) => void
}

const NONE = "—"

/**
 * Private mutual funds with their current price and its date, and a new price and
 * date to enter per fund. One Save writes every fund given a new price.
 */
const MutualFundPriceTable: React.FC<MutualFundPriceTableProps> = ({
  funds,
  onEdit,
  onDelete,
  onDirtyChange,
}) => {
  const {
    stored,
    error: loadError,
    refresh,
  } = useStoredPrices(funds.map((f) => f.id))
  const { editOf, edit, changes, clear } = usePriceEdits(stored)
  const { isSaving, error, run } = useBulkSave({
    refresh,
    clear,
    fallbackError: "Failed to save prices",
  })

  useEffect(() => {
    onDirtyChange?.(changes.length)
  }, [changes.length, onDirtyChange])

  if (funds.length === 0) {
    return (
      <EmptyState
        title={"No Mutual Fund assets yet."}
        description={"Click Add Asset to create one."}
      />
    )
  }

  const sorted = [...funds].sort(compareByName)
  const handleSave = (): Promise<void> =>
    run(() =>
      savePriceChanges(
        changes,
        (assetId) => funds.find((f) => f.id === assetId)?.name ?? assetId,
      ),
    )

  return (
    <div className="space-y-3">
      <BulkSaveBar
        label={"Save prices"}
        count={changes.length}
        isSaving={isSaving}
        onSave={handleSave}
        error={error ?? (loadError ? "Could not load current prices" : null)}
      />

      <div className="bg-white shadow rounded-lg overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200 text-sm">
          <thead className="bg-gray-50">
            <tr className="text-xs font-medium uppercase tracking-wider text-gray-500">
              <th className="px-4 py-3 text-left">{"Code"}</th>
              <th className="px-4 py-3 text-left">{"Name"}</th>
              <th className="px-4 py-3 text-left">{"Ccy"}</th>
              <th className="px-4 py-3 text-right">{"Current price"}</th>
              <th className="px-4 py-3 text-left">{"Price date"}</th>
              <th className="px-4 py-3 text-right">{"New price"}</th>
              <th className="px-4 py-3 text-left">{"Date"}</th>
              <th className="px-4 py-3 text-right">{"Actions"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {sorted.map((fund) => {
              const current = stored?.get(fund.id)
              return (
                <tr key={fund.id}>
                  <td className="px-4 py-2 font-medium text-gray-900 whitespace-nowrap">
                    {fund.displayCode}
                  </td>
                  <td className="px-4 py-2 text-gray-700">
                    {fund.name}
                    <InactiveBadge asset={fund} />
                    <InstitutionHint asset={fund} onEdit={onEdit} />
                  </td>
                  <td className="px-4 py-2 text-gray-500">
                    {getAssetCurrency(fund) || NONE}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {current ? formatPrice(current.close) : NONE}
                  </td>
                  <td className="px-4 py-2 text-gray-500 whitespace-nowrap">
                    {current ? current.priceDate : NONE}
                  </td>
                  <PriceInputCells
                    label={fund.name}
                    edit={editOf(fund.id)}
                    onEdit={(patch) => edit(fund.id, patch)}
                    disabled={isSaving}
                  />
                  <td className="px-4 py-2 text-right whitespace-nowrap">
                    <AssetRowActions
                      asset={fund}
                      onEdit={onEdit}
                      onDelete={onDelete}
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default MutualFundPriceTable
