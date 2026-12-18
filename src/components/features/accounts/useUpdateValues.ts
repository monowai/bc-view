import { useState } from "react"
import { mutate as mutateCache } from "swr"
import type { AssetValuations, StoredPrice } from "types/beancounter"
import { useValuations } from "@hooks/useValuations"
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
  hideZeroBalanceAccounts,
  saveSection,
  sectionReady,
  valuationAccounts,
  valuationFundIds,
  valuationSections,
  type SectionSaveResult,
  type ValuationSection,
} from "@lib/assets/valuations"

export interface UpdateValuesState {
  valuations: AssetValuations | undefined
  error: Error | undefined
  /** The sections on show: all of them, less what the zero-balance filter hides. */
  sections: ValuationSection[]
  /** Whether accounts with a zero balance are hidden. On until the user turns it off. */
  hideZero: boolean
  setHideZero: (hide: boolean) => void
  /** How many accounts the filter is hiding. */
  hiddenCount: number
  /** Current balances: undefined until loaded, and the load's failure. */
  balanceRows: BalanceRow[] | undefined
  balanceError: Error | undefined
  balanceEdits: Record<string, BalanceEdit>
  editBalance: (key: string, patch: Partial<BalanceEdit>) => void
  balanceChangeOf: (key: string) => BalanceChange | undefined
  /** Current prices: undefined until loaded, and the load's failure. */
  storedPrices: Map<string, StoredPrice> | undefined
  priceError: Error | undefined
  priceEditOf: (assetId: string) => PriceEdit
  editPrice: (assetId: string, patch: Partial<PriceEdit>) => void
  /** False until the current values a section shows have loaded. */
  canSave: (section: ValuationSection) => boolean
  /** The key of the section being saved; null when none is. */
  savingKey: string | null
  /** The outcome of each section's last Save, by section key. */
  outcomes: Record<string, SectionSaveResult>
  save: (section: ValuationSection) => Promise<void>
}

/**
 * Everything the "Update values" screen shows and does. It gathers svc-data's
 * list, the current balances and prices and what was typed against them, and
 * hands a section's Save to {@link saveSection}; it decides nothing itself.
 */
export function useUpdateValues(): UpdateValuesState {
  const { valuations, error, store } = useValuations()
  const assets = valuations?.assets ?? []
  const balances = useBalanceRows(valuationAccounts(assets))
  const prices = useStoredPrices(valuationFundIds(assets))
  const balanceEdits = useBalanceEdits(balances.loaded?.rows ?? [])
  const priceEdits = usePriceEdits(prices.stored)
  const [hideZero, setHideZero] = useState(true)
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [outcomes, setOutcomes] = useState<Record<string, SectionSaveResult>>(
    {},
  )

  const save = async (section: ValuationSection): Promise<void> => {
    setSavingKey(section.key)
    try {
      const result = await saveSection(
        section,
        balanceEdits.changes,
        priceEdits.changes,
      )
      if (result.valuations) await store(result.valuations)
      if (result.wrote) {
        // Whatever landed then shows as current, so it is no longer a change
        // and a retry cannot post it twice.
        await Promise.allSettled([balances.refresh(), prices.refresh()])
        void mutateCache(aggregatedHoldingsTodayKey)
        void refreshNetWorth()
      }
      setOutcomes((prev) => ({ ...prev, [section.key]: result }))
    } finally {
      setSavingKey(null)
    }
  }

  const all = valuationSections(assets)
  const shown = hideZero
    ? hideZeroBalanceAccounts(all, balances.loaded?.rows)
    : { sections: all, hiddenCount: 0 }

  return {
    valuations,
    error,
    sections: shown.sections,
    hideZero,
    setHideZero,
    hiddenCount: shown.hiddenCount,
    balanceRows: balances.loaded?.rows,
    balanceError: balances.error,
    balanceEdits: balanceEdits.edits,
    editBalance: balanceEdits.edit,
    balanceChangeOf: (key) => balanceEdits.changeByKey.get(key),
    storedPrices: prices.stored,
    priceError: prices.error,
    priceEditOf: priceEdits.editOf,
    editPrice: priceEdits.edit,
    canSave: (section) =>
      sectionReady(section, Boolean(balances.loaded), Boolean(prices.stored)),
    savingKey,
    outcomes,
    save,
  }
}
