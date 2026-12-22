/**
 * Browser-side calls for asset valuations (`/api/assets/valuations`,
 * svc-data): the user's bank accounts and private funds, and which of them
 * svc-data says are due a fresh value.
 *
 * `valuationsKey` doubles as the SWR cache key, read with
 * {@link fetchValuations}. Each call returns what svc-data sent, out of its
 * envelope, or throws `ApiError` with the server's reason.
 */
import type { AssetValuations } from "types/beancounter"
import { dataOrThrow, jsonInit } from "@utils/api/client/request"

export const valuationsKey = "/api/assets/valuations"

export async function fetchValuations(): Promise<AssetValuations> {
  return dataOrThrow(
    await fetch(valuationsKey),
    "Failed to load asset valuations",
  )
}

/**
 * Marks each asset as valued today, so a balance or price that has not changed
 * still counts as checked. Resolves to the list as it then stands.
 */
export async function confirmValuations(
  assetIds: string[],
): Promise<AssetValuations> {
  return dataOrThrow(
    await fetch(`${valuationsKey}/confirm`, jsonInit("POST", { assetIds })),
    "Failed to mark the assets as checked",
  )
}

/**
 * Stores [assetIds], one institution's assets, as the user's order of them on
 * Update values, first to last. Resolves to the list in its new order.
 */
export async function orderValuations(
  assetIds: string[],
): Promise<AssetValuations> {
  return dataOrThrow(
    await fetch(`${valuationsKey}/order`, jsonInit("PUT", { assetIds })),
    "Failed to store the order",
  )
}
