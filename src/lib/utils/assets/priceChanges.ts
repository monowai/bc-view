import useSwr from "swr"
import { BulkPriceResponse, StoredPrice } from "types/beancounter"
import {
  bulkPricesUrl,
  getBulkPrices,
  writePrice,
} from "@utils/api/client/prices"
import { readServerMessage } from "@utils/api/client/request"

/** What was entered for an asset: its new price and the date it applies from. */
export interface PriceEdit {
  price: number | ""
  date: string
}

// Unit prices carry more places than money; show what was entered.
const PRICE_DISPLAY_DECIMALS = 6

export const formatPrice = (close: number): string =>
  close.toLocaleString(undefined, {
    maximumFractionDigits: PRICE_DISPLAY_DECIMALS,
  })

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
  // One date was asked for, so the response holds one list; svc-data always sends it.
  const [prices] = Object.values(body.data)
  if (!prices) throw new Error("Prices reply had no date")
  return new Map(prices.map((p) => [p.asset.id, p]))
}

/** The stored prices of [assetIds], and `refresh`, which stores a fresh read. */
export function useStoredPrices(assetIds: string[]): {
  stored: Map<string, StoredPrice> | undefined
  error: Error | undefined
  refresh: () => Promise<unknown>
} {
  const { data, error, mutate } = useSwr<Map<string, StoredPrice>, Error>(
    assetIds.length ? [bulkPricesUrl, ...assetIds] : null,
    () => fetchStoredPrices(assetIds),
  )
  return {
    stored: data,
    error,
    // Hand SWR the fresh read: a bare mutate() resolved to the cached prices.
    refresh: () => mutate(fetchStoredPrices(assetIds), { revalidate: false }),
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
