import { PriceHistoryResponse, PricePoint } from "types/beancounter"

/** A stored closing price on a day. */
export function makePricePoint(
  overrides: Partial<PricePoint> = {},
): PricePoint {
  return { priceDate: "2026-01-31", close: 1.5, ...overrides }
}

/** svc-data `GET /prices/{assetId}/history`: oldest first, no envelope. */
export function makePriceHistoryResponse(
  prices: PricePoint[] = [makePricePoint()],
  asset: PriceHistoryResponse["asset"] = { id: "a2", code: "FUNDX" },
): PriceHistoryResponse {
  return { asset, prices }
}
