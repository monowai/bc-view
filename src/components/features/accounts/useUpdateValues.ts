import React, { useState } from "react"
import dynamic from "next/dynamic"
import { mutate as mutateCache } from "swr"
import type {
  Asset,
  AssetValuation,
  AssetValuations,
  StoredPrice,
} from "types/beancounter"
import { useValuations } from "@hooks/useValuations"
import { useAssetEditor } from "@components/features/holdings/useAssetEditor"
import { assetsKey, readAsset } from "@utils/api/client/assets"
import {
  assignInstitution,
  isInstitutionsKey,
  missingInstitutionsKey,
} from "@utils/api/client/institutions"
import { aggregatedHoldingsTodayKey } from "@utils/api/client/holdings"
import {
  confirmValuations,
  orderValuations,
} from "@utils/api/client/valuations"
import { refreshNetWorth } from "@lib/wealth/refreshNetWorth"
import { toErrorMessage } from "@lib/formatters"
import {
  unitChanges,
  useBalanceEdits,
  useBalanceRows,
  type UnitChange,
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
  enteredAssetIds,
  changesOnShow,
  groupToggled,
  groupsAllSet,
  groupsOpen,
  hideZeroBalances,
  moveFailedText,
  movesAsset,
  neighbours,
  orderWith,
  ownPortfolioRows,
  reordersOnto,
  rowsOf,
  saveReady,
  saveValues,
  valuationFundIds,
  valuationGroups,
  valuationHoldings,
  takesBalance,
  takesPrice,
  type GroupsOpen,
  type Neighbours,
  type ValuationGroup,
  type ValuesSaveResult,
} from "@lib/assets/valuations"

const SetBalanceDialog = dynamic(
  () => import("@components/features/holdings/SetBalanceDialog"),
  { ssr: false },
)

export interface UpdateValuesState {
  valuations: AssetValuations | undefined
  error: Error | undefined
  /** The assets on show, in svc-data's order, less what the zero-balance filter hides. */
  assets: AssetValuation[]
  /** Those assets by institution; a group with none on show is not here. */
  groups: ValuationGroup[]
  /** Whether a group's rows are on show. What was typed in a closed group is kept. */
  isOpen: (key: string) => boolean
  toggleGroup: (key: string) => void
  allOpen: boolean
  setAllOpen: (open: boolean) => void
  /** Whether zero balances are hidden. On until the user turns it off. */
  hideZero: boolean
  setHideZero: (hide: boolean) => void
  /** How many portfolio rows the filter is hiding. */
  hiddenCount: number
  /** Each asset's rows on show: undefined until loaded, and the load's failure. */
  /** Whether the balances are still on their way; the list waits for them. */
  balancesLoading: boolean
  balanceRows: BalanceRow[] | undefined
  balanceEdits: Record<string, BalanceEdit>
  editBalance: (key: string, patch: Partial<BalanceEdit>) => void
  balanceChangeOf: (key: string) => BalanceChange | undefined
  /** The units change entered against a fund row, typed as its balance edit. */
  unitChangeOf: (key: string) => UnitChange | undefined
  /** Current prices: undefined until loaded, and the load's failure. */
  storedPrices: Map<string, StoredPrice> | undefined
  priceError: Error | undefined
  /** The price typed for each fund; a fund never typed into has no entry. */
  priceEdits: Record<string, PriceEdit>
  editPrice: (assetId: string, patch: Partial<PriceEdit>) => void
  /** False until a row holds a value and the current values have loaded. */
  canSave: boolean
  saving: boolean
  /** The outcome of the last Save. */
  outcome: ValuesSaveResult | undefined
  save: () => Promise<void>
  /** Opens the asset's editor, where its institution is chosen. */
  editAsset: (asset: AssetValuation) => Promise<void>
  /**
   * Opens the balance dialog of an asset entered through its buckets. Once it
   * sets the balance, the asset is confirmed and read again.
   */
  setBuckets: (asset: AssetValuation) => Promise<void>
  /** Why the editor or the balance dialog could not be opened, or a set balance not confirmed. */
  editError: string | undefined
  /** Render once; holds the editor or the balance dialog while one is open. */
  editDialogs: React.ReactElement
  /** Gives the asset the institution [key], or none when empty, then rereads the list. */
  moveAsset: (asset: AssetValuation, key: string) => Promise<void>
  /** Whether a move of the asset is being saved. */
  isMoving: (assetId: string) => boolean
  /** Which asset did not move, and why. */
  moveError: string | undefined
  /** The asset being dragged; undefined when none is. */
  dragging: AssetValuation | undefined
  startDrag: (asset: AssetValuation) => void
  endDrag: () => void
  /** Whether the dragged asset would move if dropped on the group [key]. */
  canDropOn: (key: string) => boolean
  /** Moves the dragged asset to the group [key], when that moves it. */
  dropOn: (key: string) => void
  /** The assets beside [asset] in its group on show, to move it above or below. */
  neighboursOf: (asset: AssetValuation) => Neighbours
  /** Stores [asset]'s group with it beside [targetId], then rereads the list. */
  reorder: (asset: AssetValuation, targetId: string) => Promise<void>
  /** Whether the dragged asset dropped on [target] would reorder its group. */
  canReorderOnto: (target: AssetValuation) => boolean
  /** Puts the dragged asset beside [target] in its group, when that reorders it. */
  dropOnAsset: (target: AssetValuation) => void
}

/**
 * Everything the "Update values" screen shows and does. It gathers svc-data's
 * list, where each asset is held, the current prices and what was typed
 * against them, and hands Save to {@link saveValues}; it decides
 * nothing itself.
 */
export function useUpdateValues(): UpdateValuesState {
  const { valuations, error, reread } = useValuations()
  const listed = valuations?.assets ?? []
  const holdings = valuationHoldings(listed)
  const balances = useBalanceRows(holdings)
  const prices = useStoredPrices(valuationFundIds(listed))
  // A fund row's units are typed as its balance edit; only an account's rows make balance changes.
  const balanceEdits = useBalanceEdits(
    rowsOf(listed, balances.loaded?.rows ?? [], takesBalance),
  )
  const priceEdits = usePriceEdits(prices.stored)
  const [hideZero, setHideZero] = useState(true)
  const [knownOpen, setKnownOpen] = useState<GroupsOpen>({})
  const [saving, setSaving] = useState(false)
  const [outcome, setOutcome] = useState<ValuesSaveResult>()
  const [editError, setEditError] = useState<string>()
  // A saved edit can move the asset, so the list is read again.
  const editor = useAssetEditor(reread)
  // The bucketed asset whose balance dialog is open, if any.
  const [bucketAsset, setBucketAsset] = useState<Asset>()
  // One move at a time: the asset being moved, if any.
  const [movingId, setMovingId] = useState<string>()
  const [moveError, setMoveError] = useState<string>()
  const [dragging, setDragging] = useState<AssetValuation>()

  // The asset goes where svc-data lists it once read again; nothing is placed
  // here. What was typed is kept by asset, so it follows the asset.
  const moveAsset = async (
    asset: AssetValuation,
    key: string,
  ): Promise<void> => {
    if (!movesAsset(asset, key) || movingId !== undefined) return
    setMovingId(asset.assetId)
    setMoveError(undefined)
    try {
      await assignInstitution(asset, key)
      // Opened before the read, so the group it lands in is open when it appears.
      setKnownOpen((known) => ({ ...known, [key]: true }))
      // Every list, whatever country it leads with: the used ones changed.
      await Promise.allSettled([reread(), mutateCache(isInstitutionsKey)])
      void mutateCache(missingInstitutionsKey)
      void mutateCache(assetsKey)
    } catch (err) {
      setMoveError(moveFailedText(asset.name, err))
    }
    setMovingId(undefined)
  }

  // The asset takes the place svc-data gives it once read again.
  const reorder = async (
    asset: AssetValuation,
    targetId: string,
  ): Promise<void> => {
    if (movingId !== undefined) return
    setMovingId(asset.assetId)
    setMoveError(undefined)
    try {
      await orderValuations(orderWith(listed, asset, targetId))
      await reread()
    } catch (err) {
      setMoveError(moveFailedText(asset.name, err))
    }
    setMovingId(undefined)
  }

  const canReorderOnto = (target: AssetValuation): boolean =>
    dragging !== undefined &&
    movingId === undefined &&
    reordersOnto(dragging, target)

  const canDropOn = (key: string): boolean =>
    dragging !== undefined &&
    movingId === undefined &&
    movesAsset(dragging, key)

  // The list carries no asset to edit, so it is read when the editor is asked for.
  const editAsset = async (listed: AssetValuation): Promise<void> => {
    try {
      const asset = await readAsset(listed.assetId)
      setEditError(undefined)
      editor.handleEditAsset(asset)
    } catch (err) {
      setEditError(
        `Could not open ${listed.name} to edit: ${toErrorMessage(err, "the asset could not be read")}`,
      )
    }
  }

  const setBuckets = async (listed: AssetValuation): Promise<void> => {
    try {
      const asset = await readAsset(listed.assetId)
      setEditError(undefined)
      setBucketAsset(asset)
    } catch (err) {
      setEditError(
        `Could not open ${listed.name} to set its balance: ${toErrorMessage(err, "the asset could not be read")}`,
      )
    }
  }

  // The dialog posted the BALANCE; a BALANCE never stamps the valued date, so
  // the asset is confirmed here, as a Save confirms what it wrote.
  const bucketsSet = async (): Promise<void> => {
    const asset = bucketAsset
    setBucketAsset(undefined)
    if (!asset) return
    try {
      await confirmValuations([asset.id])
    } catch (err) {
      setEditError(
        `The balance of ${asset.name} was set but not marked as checked: ${toErrorMessage(err, "try again")}`,
      )
    }
    await Promise.allSettled([reread(), balances.refresh()])
    void mutateCache(aggregatedHoldingsTodayKey)
    void refreshNetWorth()
  }

  // Rows in a portfolio shared with the user go first, before any other rule.
  const ownRows = ownPortfolioRows(listed, balances.loaded?.rows)
  const shown = hideZero
    ? hideZeroBalances(listed, ownRows)
    : { assets: listed, rows: ownRows, hiddenCount: 0 }
  const groups = valuationGroups(shown.assets)
  // A group seen for the first time takes its starting state; storing it means
  // the list read again after a Save cannot close a group that was open.
  const open = groupsOpen(knownOpen, groups)
  if (open !== knownOpen) setKnownOpen(open)
  // Units change at the price typed for the fund, or else the one stored.
  const priceOf = (assetId: string): number => {
    const typed = priceEdits.edits[assetId]?.price
    return typed !== undefined && typed !== "" && typed > 0
      ? typed
      : (prices.stored?.get(assetId)?.close ?? 0)
  }
  const units = unitChanges(
    rowsOf(listed, shown.rows ?? [], takesPrice),
    balanceEdits.edits,
    priceOf,
  )
  const unitByKey = new Map(units.map((change) => [change.row.key, change]))
  // Only what is on show counts: a value typed into a row since hidden is
  // neither entered nor written.
  const entered = enteredAssetIds(
    shown.rows ?? [],
    balanceEdits.edits,
    priceEdits.edits,
  )

  const save = async (): Promise<void> => {
    setSaving(true)
    try {
      const result = await saveValues(
        shown.assets,
        changesOnShow(balanceEdits.changes, shown.rows),
        priceEdits.changes,
        units,
        entered,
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
      // A clean save leaves nothing entered. After a failure what was typed
      // stays to retry; what landed now equals the current value, so it is
      // confirmed again without a second write.
      if (result.errors.length === 0) {
        balanceEdits.clear()
        priceEdits.clear()
      }
      setOutcome(result)
    } finally {
      setSaving(false)
    }
  }

  return {
    valuations,
    error,
    assets: shown.assets,
    groups,
    isOpen: (key) => open[key] ?? false,
    toggleGroup: (key) => setKnownOpen(groupToggled(open, key)),
    allOpen: groups.every((group) => open[group.key]),
    setAllOpen: (value) => setKnownOpen(groupsAllSet(open, groups, value)),
    hideZero,
    setHideZero,
    hiddenCount: shown.hiddenCount,
    // The list waits for the balances, so zero ones are hidden before it is
    // first drawn, not after.
    balancesLoading: holdings.length > 0 && !balances.loaded && !balances.error,
    balanceRows: shown.rows,
    balanceEdits: balanceEdits.edits,
    editBalance: balanceEdits.edit,
    balanceChangeOf: (key) => balanceEdits.changeByKey.get(key),
    unitChangeOf: (key) => unitByKey.get(key),
    storedPrices: prices.stored,
    priceError: prices.error,
    priceEdits: priceEdits.edits,
    editPrice: priceEdits.edit,
    canSave: saveReady(
      shown.assets,
      entered,
      Boolean(balances.loaded),
      Boolean(prices.stored),
    ),
    saving,
    outcome,
    save,
    editAsset,
    setBuckets,
    editError,
    editDialogs: React.createElement(
      React.Fragment,
      null,
      editor.assetEditDialogs,
      bucketAsset &&
        React.createElement(SetBalanceDialog, {
          asset: bucketAsset,
          onClose: () => setBucketAsset(undefined),
          onComplete: bucketsSet,
        }),
    ),
    moveAsset,
    isMoving: (assetId) => movingId === assetId,
    moveError,
    dragging,
    startDrag: setDragging,
    endDrag: () => setDragging(undefined),
    canDropOn,
    dropOn: (key) => {
      if (dragging && canDropOn(key)) void moveAsset(dragging, key)
      setDragging(undefined)
    },
    neighboursOf: (asset) => {
      const group = groups.find((g) => g.key === (asset.institutionId ?? ""))
      return group ? neighbours(group, asset) : {}
    },
    reorder,
    canReorderOnto,
    dropOnAsset: (target) => {
      if (dragging && canReorderOnto(target))
        void reorder(dragging, target.assetId)
      setDragging(undefined)
    },
  }
}
