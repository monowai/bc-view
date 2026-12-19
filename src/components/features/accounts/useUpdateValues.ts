import React, { useState } from "react"
import { mutate as mutateCache } from "swr"
import type {
  AssetValuation,
  AssetValuations,
  StoredPrice,
} from "types/beancounter"
import { useValuations } from "@hooks/useValuations"
import { useAssetEditor } from "@components/features/holdings/useAssetEditor"
import { findAsset } from "@utils/api/client/assets"
import { aggregatedHoldingsTodayKey } from "@utils/api/client/holdings"
import { refreshNetWorth } from "@lib/wealth/refreshNetWorth"
import {
  useBalanceEdits,
  useBalanceRows,
  type BalanceChange,
  type BalanceEdit,
  type BalanceRow,
} from "@lib/assets/balanceChanges"
import {
  usePriceEdits,
  useStoredPrices,
  type PriceEdit,
} from "@lib/assets/priceChanges"
import {
  changedAssetIds,
  clearTick,
  hideZeroBalanceAccounts,
  saveReady,
  saveValues,
  toggleTick,
  valuationFundIds,
  valuationHoldings,
  type ValuesSaveResult,
} from "@lib/assets/valuations"

export interface UpdateValuesState {
  valuations: AssetValuations | undefined
  error: Error | undefined
  /** The assets on show, in svc-data's order, less what the zero-balance filter hides. */
  assets: AssetValuation[]
  /** Whether accounts with a zero balance are hidden. On until the user turns it off. */
  hideZero: boolean
  setHideZero: (hide: boolean) => void
  /** How many accounts the filter is hiding. */
  hiddenCount: number
  /** Where each asset is held: undefined until loaded, and the load's failure. */
  balanceRows: BalanceRow[] | undefined
  balanceError: Error | undefined
  balanceEdits: Record<string, BalanceEdit>
  editBalance: (row: BalanceRow, patch: Partial<BalanceEdit>) => void
  balanceChangeOf: (key: string) => BalanceChange | undefined
  /** Current prices: undefined until loaded, and the load's failure. */
  storedPrices: Map<string, StoredPrice> | undefined
  priceError: Error | undefined
  /** The price typed for each fund; a fund never typed into has no entry. */
  priceEdits: Record<string, PriceEdit>
  editPrice: (assetId: string, patch: Partial<PriceEdit>) => void
  /** Whether the asset was given a new balance or price. */
  isChanged: (assetId: string) => boolean
  /** Whether the asset is ticked "No change". */
  isTicked: (assetId: string) => boolean
  toggleTick: (assetId: string) => void
  /** False until a row is changed or ticked and the current values have loaded. */
  canSave: boolean
  saving: boolean
  /** The outcome of the last Save. */
  outcome: ValuesSaveResult | undefined
  save: () => Promise<void>
  /** Opens the asset's editor, where its institution is chosen. */
  editAsset: (asset: AssetValuation) => Promise<void>
  /** Why the editor could not be opened. */
  editError: string | undefined
  /** Render once; holds the editor while it is open. */
  editDialogs: React.ReactElement
}

/**
 * Everything the "Update values" screen shows and does. It gathers svc-data's
 * list, where each asset is held, the current prices and what was typed or
 * ticked against them, and hands Save to {@link saveValues}; it decides
 * nothing itself.
 */
export function useUpdateValues(): UpdateValuesState {
  const { valuations, error, reread } = useValuations()
  const listed = valuations?.assets ?? []
  const balances = useBalanceRows(valuationHoldings(listed))
  const prices = useStoredPrices(valuationFundIds(listed))
  const balanceEdits = useBalanceEdits(balances.loaded?.rows ?? [])
  const priceEdits = usePriceEdits(prices.stored)
  const [hideZero, setHideZero] = useState(true)
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())
  const [saving, setSaving] = useState(false)
  const [outcome, setOutcome] = useState<ValuesSaveResult>()
  const [editError, setEditError] = useState<string>()
  // A saved edit can move the asset, so the list is read again.
  const editor = useAssetEditor(reread)

  // The list carries no asset to edit, so it is read when the editor is asked for.
  const editAsset = async (listed: AssetValuation): Promise<void> => {
    const asset = await findAsset(listed.assetId)
    setEditError(asset ? undefined : `Could not open ${listed.name} to edit`)
    if (asset) editor.handleEditAsset(asset)
  }

  const shown = hideZero
    ? hideZeroBalanceAccounts(listed, balances.loaded?.rows)
    : { assets: listed, hiddenCount: 0 }
  const changed = changedAssetIds(balanceEdits.changes, priceEdits.changes)

  // saveValues never throws and each read settles, so `saving` always clears.
  const save = async (): Promise<void> => {
    setSaving(true)
    const result = await saveValues(
      shown.assets,
      balanceEdits.changes,
      priceEdits.changes,
      ticked,
    )
    // Whatever landed then shows as current, so it is no longer a change and
    // a retry cannot post it twice; the list comes back in its new order.
    await Promise.allSettled([
      reread(),
      ...(result.wrote ? [balances.refresh(), prices.refresh()] : []),
    ])
    if (result.wrote) {
      void mutateCache(aggregatedHoldingsTodayKey)
      void refreshNetWorth()
    }
    if (result.confirmedCount > 0) setTicked(new Set())
    setOutcome(result)
    setSaving(false)
  }

  return {
    valuations,
    error,
    assets: shown.assets,
    hideZero,
    setHideZero,
    hiddenCount: shown.hiddenCount,
    balanceRows: balances.loaded?.rows,
    balanceError: balances.error,
    balanceEdits: balanceEdits.edits,
    editBalance: (row, patch) => {
      setTicked((prev) => clearTick(prev, row.account.id))
      balanceEdits.edit(row.key, patch)
    },
    balanceChangeOf: (key) => balanceEdits.changeByKey.get(key),
    storedPrices: prices.stored,
    priceError: prices.error,
    priceEdits: priceEdits.edits,
    editPrice: (assetId, patch) => {
      setTicked((prev) => clearTick(prev, assetId))
      priceEdits.edit(assetId, patch)
    },
    isChanged: (assetId) => changed.has(assetId),
    isTicked: (assetId) => ticked.has(assetId),
    toggleTick: (assetId) =>
      setTicked((prev) => toggleTick(prev, assetId, changed)),
    canSave: saveReady(
      shown.assets,
      changed,
      ticked,
      Boolean(balances.loaded),
      Boolean(prices.stored),
    ),
    saving,
    outcome,
    save,
    editAsset,
    editError,
    editDialogs: editor.assetEditDialogs,
  }
}
