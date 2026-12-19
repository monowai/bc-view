import React, { useEffect } from "react"
import { Asset } from "types/beancounter"
import MathInput from "@components/ui/MathInput"
import EmptyState from "@components/ui/EmptyState"
import NotInUseBadge from "@components/features/accounts/NotInUseBadge"
import InstitutionHint from "@components/features/accounts/InstitutionHint"
import { SegmentedChoice } from "@components/features/transactions/TrnFormParts"
import { categoryLabel } from "@components/features/accounts/accountTypes"
import AssetRowActions from "@components/features/accounts/AssetRowActions"
import {
  AMOUNT_INPUT_CLASS,
  BulkSaveBar,
  LoadingBlock,
  PriceInputCells,
  ShowZeroToggle,
} from "@components/features/accounts/BulkEditParts"
import { compareByName, getAssetCurrency } from "@lib/assets/assetUtils"
import { formatCurrency, formatPrice, amountOrBlank } from "@lib/formatters"
import {
  BalanceRow,
  balanceAccount,
  saveBalanceChanges,
  useBalanceEdits,
  useBalanceRows,
} from "@lib/assets/balanceChanges"
import {
  savePriceChanges,
  usePriceEdits,
  useStoredPrices,
} from "@lib/assets/priceChanges"
import { useBulkSave } from "@hooks/useBulkSave"

interface AllAssetsTableProps {
  assets: Asset[]
  onEdit: (asset: Asset) => void
  onDelete: (asset: Asset) => void
  onSetPrice: (asset: Asset) => void
  onSetBalances: (asset: Asset) => void
  onSetBalance: (asset: Asset) => void
  /** Called after a save, which may have moved holdings. */
  onSaved: () => void
  /** Told how many unsaved changes the table holds, whenever that changes. */
  onDirtyChange?: (count: number) => void
}

const NONE = "—"

/**
 * How an asset is edited here: a bank account by its balance in each portfolio, a
 * fund or property by its price, anything else (a policy) only through its own dialog.
 */
type Kind = "balance" | "price" | "plain"
const kindOf = (asset: Asset): Kind => {
  const category = asset.assetCategory?.id
  if (category === "ACCOUNT") return "balance"
  return category === "MUTUAL FUND" || category === "RE" ? "price" : "plain"
}

/** A bank account's balance in one portfolio, or one asset. */
type Line =
  | { kind: "balance"; key: string; asset: Asset; row: BalanceRow }
  | { kind: "price" | "plain"; key: string; asset: Asset }

/**
 * Every custom asset, with bank balances and prices edited in place. One Save posts
 * each changed balance and writes each changed price.
 */
const AllAssetsTable: React.FC<AllAssetsTableProps> = ({
  assets,
  onEdit,
  onDelete,
  onSetPrice,
  onSetBalances,
  onSetBalance,
  onSaved,
  onDirtyChange,
}) => {
  const accounts = assets.filter((a) => kindOf(a) === "balance")
  const priced = assets.filter((a) => kindOf(a) === "price")
  const {
    loaded,
    error: balanceError,
    refresh: refreshBalances,
  } = useBalanceRows(accounts.map(balanceAccount))
  const {
    stored,
    error: priceError,
    refresh: refreshPrices,
  } = useStoredPrices(priced.map((a) => a.id))
  const rows = loaded?.rows ?? []
  const balances = useBalanceEdits(rows)
  const prices = usePriceEdits(stored)
  const changeCount = balances.changes.length + prices.changes.length
  const { isSaving, error, run } = useBulkSave({
    refresh: () => Promise.allSettled([refreshBalances(), refreshPrices()]),
    clear: () => {
      balances.clear()
      prices.clear()
    },
    onSaved,
    fallbackError: "Failed to save changes",
  })

  useEffect(() => {
    onDirtyChange?.(changeCount)
  }, [changeCount, onDirtyChange])

  if (assets.length === 0) {
    return (
      <EmptyState
        title={"You have no custom assets. Click Add Asset to create one."}
      />
    )
  }

  const held = new Set(rows.map((row) => row.account.id))
  const shownByAccount = new Map<string, BalanceRow[]>()
  for (const row of balances.shown) {
    shownByAccount.set(row.account.id, [
      ...(shownByAccount.get(row.account.id) ?? []),
      row,
    ])
  }

  // Balance rows arrive sorted by portfolio within an account, and the sort is
  // stable, so sorting by asset name keeps them in that order.
  const lines: Line[] = assets
    .flatMap((asset): Line[] => {
      const kind = kindOf(asset)
      if (kind !== "balance") return [{ kind, key: asset.id, asset }]
      if (!held.has(asset.id)) return [{ kind: "plain", key: asset.id, asset }]
      return (shownByAccount.get(asset.id) ?? []).map((row) => ({
        kind: "balance",
        key: row.key,
        asset,
        row,
      }))
    })
    .sort((a, b) => compareByName(a.asset, b.asset))

  const handleSave = (): Promise<void> =>
    run(async () => {
      await saveBalanceChanges(balances.changes)
      await savePriceChanges(
        prices.changes,
        (assetId) => assets.find((a) => a.id === assetId)?.name ?? assetId,
      )
    })

  const isLoading =
    (accounts.length > 0 && !loaded && !balanceError) ||
    (priced.length > 0 && !stored && !priceError)

  const currentOf = (line: Line): React.ReactNode => {
    if (line.kind === "balance") {
      return `${line.row.currency} ${formatCurrency(line.row.balance)}`
    }
    const current = line.kind === "price" && stored?.get(line.asset.id)
    if (!current) return NONE
    return (
      <>
        <div>{formatPrice(current.close)}</div>
        <div className="text-xs text-gray-500">{current.priceDate}</div>
      </>
    )
  }

  const inputCells = (line: Line): React.ReactNode => {
    const { asset } = line
    if (line.kind === "balance") {
      const { row } = line
      const change = balances.changeByKey.get(row.key)
      return (
        <>
          <td className="px-4 py-2">
            <MathInput
              aria-label={`New balance for ${asset.name} in ${row.portfolio.name}`}
              value={balances.edits[row.key]?.target ?? row.balance}
              onChange={(value) =>
                balances.edit(row.key, { target: amountOrBlank(value) })
              }
              className={AMOUNT_INPUT_CLASS}
              disabled={isSaving}
            />
          </td>
          <td className="px-4 py-2 min-w-48">
            {change && (
              <SegmentedChoice
                name={`trn-type-${row.key}`}
                legend={`Transaction type for ${asset.name} in ${row.portfolio.name}`}
                value={change.type}
                options={change.options}
                onChange={(value) =>
                  balances.edit(row.key, { chosenType: value })
                }
              />
            )}
          </td>
        </>
      )
    }
    if (line.kind === "price") {
      return (
        <PriceInputCells
          label={asset.name}
          edit={prices.editOf(asset.id)}
          onEdit={(patch) => prices.edit(asset.id, patch)}
          disabled={isSaving}
        />
      )
    }
    return (
      <>
        <td className="px-4 py-2"></td>
        <td className="px-4 py-2 min-w-48"></td>
      </>
    )
  }

  return (
    <div className="space-y-3">
      <BulkSaveBar
        label={"Save changes"}
        count={changeCount}
        isSaving={isSaving}
        onSave={handleSave}
        error={
          error ??
          (balanceError || priceError
            ? "Could not load current balances and prices"
            : null)
        }
        leading={
          balances.zeroCount > 0 && (
            <ShowZeroToggle
              count={balances.zeroCount}
              checked={balances.showZero}
              onChange={balances.setShowZero}
            />
          )
        }
      />

      {isLoading ? (
        <LoadingBlock />
      ) : (
        <div className="bg-white shadow rounded-lg overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50">
              <tr className="text-xs font-medium uppercase tracking-wider text-gray-500">
                <th className="px-4 py-3 text-left">{"Code"}</th>
                <th className="px-4 py-3 text-left">{"Name"}</th>
                <th className="px-4 py-3 text-left">{"Type"}</th>
                <th className="px-4 py-3 text-left">{"Portfolio"}</th>
                <th className="px-4 py-3 text-left">{"Ccy"}</th>
                <th className="px-4 py-3 text-right">{"Current"}</th>
                <th className="px-4 py-3 text-right">{"New"}</th>
                <th className="px-4 py-3 text-left">{"Type/Date"}</th>
                <th className="px-4 py-3 text-right">{"Actions"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {lines.map((line) => {
                const { asset } = line
                return (
                  <tr key={line.key}>
                    <td className="px-4 py-2 font-medium text-gray-900 whitespace-nowrap">
                      {asset.displayCode}
                    </td>
                    <td className="px-4 py-2 text-gray-700">
                      {asset.name}
                      <NotInUseBadge asset={asset} />
                      <InstitutionHint asset={asset} onEdit={onEdit} />
                    </td>
                    <td className="px-4 py-2 text-gray-500 whitespace-nowrap">
                      {categoryLabel(asset)}
                    </td>
                    <td className="px-4 py-2 text-gray-600">
                      {line.kind === "balance" && line.row.portfolio.name}
                    </td>
                    <td className="px-4 py-2 text-gray-500">
                      {getAssetCurrency(asset) || NONE}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums whitespace-nowrap">
                      {currentOf(line)}
                    </td>
                    {inputCells(line)}
                    <td className="px-4 py-2 text-right whitespace-nowrap">
                      <AssetRowActions
                        asset={asset}
                        onEdit={onEdit}
                        onDelete={onDelete}
                        categoryActions={
                          line.kind === "plain"
                            ? { onSetPrice, onSetBalances, onSetBalance }
                            : undefined
                        }
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export default AllAssetsTable
