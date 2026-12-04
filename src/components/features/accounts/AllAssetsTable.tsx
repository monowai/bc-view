import React, { useState } from "react"
import { Asset } from "types/beancounter"
import MathInput from "@components/ui/MathInput"
import Alert from "@components/ui/Alert"
import Spinner from "@components/ui/Spinner"
import { SegmentedChoice } from "@components/features/transactions/TrnFormParts"
import { categoryLabel } from "@components/features/accounts/accountTypes"
import { compareByName, getAssetCurrency } from "@lib/assets/assetUtils"
import { formatCurrency, todayIso } from "@lib/formatters"
import {
  BalanceEdit,
  BalanceRow,
  balanceChanges,
  saveBalanceChanges,
  shownBalanceRows,
  useBalanceRows,
} from "@lib/assets/balanceChanges"
import {
  formatPrice,
  PriceEdit,
  priceChanges,
  savePriceChanges,
  useStoredPrices,
} from "@lib/assets/priceChanges"

interface AllAssetsTableProps {
  assets: Asset[]
  onEdit: (asset: Asset) => void
  onDelete: (asset: Asset) => void
  onSetPrice: (asset: Asset) => void
  onSetBalances: (asset: Asset) => void
  onSetBalance: (asset: Asset) => void
  /** Called after a save, which may have moved holdings. */
  onSaved?: () => void
}

/** Categories priced inline; bank accounts are balanced inline. */
const PRICED = ["MUTUAL FUND", "RE"]
const NONE = "—"
const INPUT_CLASS =
  "w-32 text-right border-gray-300 rounded-md shadow-sm px-2 py-1 border focus:ring-blue-500 focus:border-blue-500"

/**
 * A bank account's balance in one portfolio, an asset priced inline, or an asset
 * edited only through its own dialog (a policy, or an account no portfolio holds).
 */
type Line =
  | { kind: "balance"; key: string; asset: Asset; row: BalanceRow }
  | { kind: "price" | "plain"; key: string; asset: Asset }

const categoryOf = (asset: Asset): string => asset.assetCategory?.id ?? ""
const portfolioName = (line: Line): { name: string } =>
  line.kind === "balance" ? line.row.portfolio : { name: "" }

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
}) => {
  const accounts = assets.filter((a) => categoryOf(a) === "ACCOUNT")
  const priced = assets.filter((a) => PRICED.includes(categoryOf(a)))
  const {
    loaded,
    error: balanceError,
    refresh: refreshBalances,
  } = useBalanceRows(accounts)
  const {
    stored,
    error: priceError,
    refresh: refreshPrices,
  } = useStoredPrices(priced.map((a) => a.id))
  const [balanceEdits, setBalanceEdits] = useState<Record<string, BalanceEdit>>(
    {},
  )
  const [priceEdits, setPriceEdits] = useState<Record<string, PriceEdit>>({})
  const [showZero, setShowZero] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const rows = loaded?.rows ?? []
  const shownKeys = new Set(
    shownBalanceRows(rows, balanceEdits, showZero).map((r) => r.key),
  )
  const zeroCount = rows.filter((row) => row.balance === 0).length
  const bChanges = balanceChanges(rows, balanceEdits)
  const changeByKey = new Map(bChanges.map((c) => [c.row.key, c]))
  const pChanges = priceChanges(priceEdits, stored)
  const changeCount = bChanges.length + pChanges.length

  const lines: Line[] = assets
    .flatMap((asset): Line[] => {
      if (categoryOf(asset) === "ACCOUNT") {
        const held = rows.filter((r) => r.account.id === asset.id)
        if (held.length === 0) return [{ kind: "plain", key: asset.id, asset }]
        return held
          .filter((r) => shownKeys.has(r.key))
          .map((row) => ({ kind: "balance", key: row.key, asset, row }))
      }
      return [
        {
          kind: PRICED.includes(categoryOf(asset)) ? "price" : "plain",
          key: asset.id,
          asset,
        },
      ]
    })
    .sort(
      (a, b) =>
        compareByName(a.asset, b.asset) ||
        compareByName(portfolioName(a), portfolioName(b)),
    )

  const editBalance = (key: string, patch: Partial<BalanceEdit>): void =>
    setBalanceEdits((prev) => ({
      ...prev,
      [key]: { ...(prev[key] ?? { target: "", chosenType: null }), ...patch },
    }))

  // Untouched, an asset shows its current price, so only a new price is a change.
  const priceEditOf = (assetId: string): PriceEdit =>
    priceEdits[assetId] ?? {
      price: stored?.get(assetId)?.close ?? "",
      date: todayIso(),
    }

  const editPrice = (assetId: string, patch: Partial<PriceEdit>): void =>
    setPriceEdits((prev) => ({
      ...prev,
      [assetId]: { ...priceEditOf(assetId), ...patch },
    }))

  const handleSave = async (): Promise<void> => {
    setIsSaving(true)
    setSaveError(null)
    let failure: string | null = null
    try {
      await saveBalanceChanges(bChanges)
      await savePriceChanges(
        pChanges,
        (assetId) => assets.find((a) => a.id === assetId)?.name ?? assetId,
      )
    } catch (err) {
      failure = err instanceof Error ? err.message : "Failed to save changes"
    }
    // Reread either way: whatever did save then shows as current, so it is no
    // longer a change and a retry cannot post it twice.
    await Promise.allSettled([
      accounts.length ? refreshBalances() : undefined,
      priced.length ? refreshPrices() : undefined,
    ])
    if (failure) {
      setSaveError(failure)
    } else {
      setBalanceEdits({})
      setPriceEdits({})
    }
    setIsSaving(false)
    onSaved?.()
  }

  if (assets.length === 0) {
    return (
      <div className="bg-gray-50 border border-gray-200 rounded-lg p-8 text-center text-gray-600">
        <p>{"You have no custom assets. Click Add Asset to create one."}</p>
      </div>
    )
  }

  const isLoading =
    (accounts.length > 0 && !loaded && !balanceError) ||
    (priced.length > 0 && !stored && !priceError)

  const ownAction = (asset: Asset): React.ReactElement =>
    categoryOf(asset) === "ACCOUNT" ? (
      <button
        type="button"
        onClick={() => onSetBalances(asset)}
        className="text-purple-600 hover:text-purple-900"
      >
        <i className="fas fa-balance-scale mr-1"></i>
        {"Set Balances"}
      </button>
    ) : categoryOf(asset) === "POLICY" ? (
      <button
        type="button"
        onClick={() => onSetBalance(asset)}
        className="text-amber-700 hover:text-amber-900"
      >
        <i className="fas fa-piggy-bank mr-1"></i>
        {"Set Balance"}
      </button>
    ) : (
      <button
        type="button"
        onClick={() => onSetPrice(asset)}
        className="text-green-700 hover:text-green-900"
      >
        <i className="fas fa-dollar-sign mr-1"></i>
        {"Set Price"}
      </button>
    )

  const renderCells = (
    line: Line,
  ): {
    current: React.ReactNode
    input: React.ReactNode
    typeOrDate: React.ReactNode
  } => {
    const { asset } = line
    if (line.kind === "balance") {
      const { row } = line
      const change = changeByKey.get(row.key)
      return {
        current: `${row.currency} ${formatCurrency(row.balance)}`,
        input: (
          <MathInput
            aria-label={`New balance for ${asset.name} in ${row.portfolio.name}`}
            value={balanceEdits[row.key]?.target ?? row.balance}
            onChange={(value) =>
              editBalance(row.key, { target: String(value) })
            }
            onClear={() => editBalance(row.key, { target: "" })}
            className={INPUT_CLASS}
            disabled={isSaving}
          />
        ),
        typeOrDate: change && (
          <SegmentedChoice
            name={`trn-type-${row.key}`}
            legend={`Transaction type for ${asset.name} in ${row.portfolio.name}`}
            value={change.type}
            options={change.options}
            onChange={(value) => editBalance(row.key, { chosenType: value })}
          />
        ),
      }
    }
    if (line.kind === "price") {
      const current = stored?.get(asset.id)
      const { price, date } = priceEditOf(asset.id)
      return {
        current: current ? (
          <>
            <div>{formatPrice(current.close)}</div>
            <div className="text-xs text-gray-500">{current.priceDate}</div>
          </>
        ) : (
          NONE
        ),
        input: (
          <MathInput
            aria-label={`New price for ${asset.name}`}
            value={price}
            onChange={(value) => editPrice(asset.id, { price: value })}
            onClear={() => editPrice(asset.id, { price: "" })}
            className={INPUT_CLASS}
            disabled={isSaving}
          />
        ),
        typeOrDate: (
          <input
            type="date"
            aria-label={`Price date for ${asset.name}`}
            value={date}
            max={todayIso()}
            onChange={(e) => editPrice(asset.id, { date: e.target.value })}
            className="border-gray-300 rounded-md shadow-sm px-2 py-1 border focus:ring-blue-500 focus:border-blue-500"
            disabled={isSaving}
          />
        ),
      }
    }
    return { current: NONE, input: null, typeOrDate: null }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {zeroCount > 0 ? (
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <input
              id="all-assets-show-zero-balances"
              type="checkbox"
              checked={showZero}
              onChange={(e) => setShowZero(e.target.checked)}
            />
            <label htmlFor="all-assets-show-zero-balances">
              {`Show zero balances (${zeroCount})`}
            </label>
          </div>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={handleSave}
          disabled={changeCount === 0 || isSaving}
          className="px-4 py-2 rounded-md text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
        >
          {isSaving
            ? "Saving..."
            : changeCount === 0
              ? "Save changes"
              : `Save changes (${changeCount})`}
        </button>
      </div>

      {(saveError || balanceError || priceError) && (
        <Alert className="p-3">
          {saveError ?? "Could not load current balances and prices"}
        </Alert>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-8">
          <Spinner size="2xl" className="text-blue-600" label="Loading..." />
        </div>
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
                const { current, input, typeOrDate } = renderCells(line)
                return (
                  <tr key={line.key}>
                    <td className="px-4 py-2 font-medium text-gray-900 whitespace-nowrap">
                      {asset.displayCode}
                    </td>
                    <td className="px-4 py-2 text-gray-700">{asset.name}</td>
                    <td className="px-4 py-2 text-gray-500 whitespace-nowrap">
                      {categoryLabel(asset)}
                    </td>
                    <td className="px-4 py-2 text-gray-600">
                      {portfolioName(line).name}
                    </td>
                    <td className="px-4 py-2 text-gray-500">
                      {getAssetCurrency(asset) || NONE}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums whitespace-nowrap">
                      {current}
                    </td>
                    <td className="px-4 py-2">{input}</td>
                    <td className="px-4 py-2 min-w-48">{typeOrDate}</td>
                    <td className="px-4 py-2 text-right whitespace-nowrap">
                      <div className="flex justify-end gap-4 font-medium">
                        {line.kind === "plain" && ownAction(asset)}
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
