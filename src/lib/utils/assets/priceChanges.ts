import { useState } from "react"
import useSwr from "swr"
import { BulkPriceResponse, StoredPrice } from "types/beancounter"
import {
  bulkPricesUrl,
  getBulkPrices,
  writePrice,
} from "@utils/api/client/prices"
import { readServerMessage } from "@utils/api/client/request"
import { todayIso } from "@lib/formatters"

/** What was entered for an asset: its new price and the date it applies from. */
export interface PriceEdit {
  price: number | ""
  date: string
}

export interface PriceChange {
  assetId: string
  price: number
  date: string
}

/** Each asset's latest stored price, keyed by asset id. */
export async function fetchStoredPrices(
  assetIds: string[],
): Promise<Map<string, StoredPrice>> {
  const response = await getBulkPrices({
    dates: ["today"],
    assets: assetIds.map((assetId) => ({ assetId })),
  })
  if (!response.ok) throw new Error("Failed to load prices")
  const body: BulkPriceResponse = await response.json()
  // One date was asked for, so the response holds at most one list. svc-data sends
  // none when it resolves none of the assets, and then no asset has a price.
  const [prices = []] = Object.values(body.data)
  return new Map(prices.map((p) => [p.asset.id, p]))
}

/**
 * The stored prices of [assetIds], and `refresh`, which stores a fresh read. Keyed by
 * the sorted ids, so the same assets in any order share one cache entry.
 */
export function useStoredPrices(assetIds: string[]): {
  stored: Map<string, StoredPrice> | undefined
  error: Error | undefined
  refresh: () => Promise<unknown>
} {
  const { data, error, mutate } = useSwr<Map<string, StoredPrice>, Error>(
    assetIds.length ? [bulkPricesUrl, ...[...assetIds].sort()] : null,
    () => fetchStoredPrices(assetIds),
  )
  return {
    stored: data,
    error,
    // Hand SWR the fresh read: a bare mutate() resolved to the cached prices. SWR
    // calls the function only when there is a key, so no assets means no request.
    refresh: () =>
      mutate(() => fetchStoredPrices(assetIds), { revalidate: false }),
  }
}

/**
 * Each asset given a price above zero that differs from its current one. A new date
 * alone is no change.
 */
export const priceChanges = (
  edits: Record<string, PriceEdit>,
  stored: Map<string, StoredPrice> | undefined,
): PriceChange[] =>
  Object.entries(edits).flatMap(([assetId, { price, date }]) =>
    price !== "" && price > 0 && price !== stored?.get(assetId)?.close
      ? [{ assetId, price, date }]
      : [],
  )

/** The prices entered against [stored], and the changes they make. */
export function usePriceEdits(stored: Map<string, StoredPrice> | undefined): {
  /** What was typed, by asset id; an asset never typed into has no entry. */
  edits: Record<string, PriceEdit>
  editOf: (assetId: string) => PriceEdit
  edit: (assetId: string, patch: Partial<PriceEdit>) => void
  changes: PriceChange[]
  clear: () => void
} {
  const [edits, setEdits] = useState<Record<string, PriceEdit>>({})

  // Untouched, an asset shows its current price, so only a new price is a change.
  const untouched = (assetId: string): PriceEdit => ({
    price: stored?.get(assetId)?.close ?? "",
    date: todayIso(),
  })

  return {
    edits,
    editOf: (assetId) => edits[assetId] ?? untouched(assetId),
    // Patch the latest edits, not this render's, so batched edits all land.
    edit: (assetId, patch) =>
      setEdits((prev) => ({
        ...prev,
        [assetId]: { ...(prev[assetId] ?? untouched(assetId)), ...patch },
      })),
    changes: priceChanges(edits, stored),
    clear: () => setEdits({}),
  }
}

/** Writes each price in turn; a failure names the asset by [nameOf]. */
export async function savePriceChanges(
  changes: PriceChange[],
  nameOf: (assetId: string) => string,
): Promise<void> {
  for (const { assetId, date, price } of changes) {
    const response = await writePrice({ assetId, date, closePrice: price })
    if (!response.ok) {
      const reason = await readServerMessage(response)
      throw new Error(
        `Failed to save the price for ${nameOf(assetId)}${reason ? `: ${reason}` : ""}`,
      )
    }
  }
}
