import type { TrnType } from "./trn"

// svc-data GET /news article. `source` is the article URL (EODHD) or the
// publisher name (AlphaVantage).
export interface NewsArticle {
  title: string
  summary: string
  source: string
  timePublished: string
  sentimentLabel: string
  sentimentScore: number
}

// svc-data GET /news body — an empty object when the provider has no coverage.
export interface NewsResponse {
  feed?: NewsArticle[]
  count?: number
}

export interface PriceData {
  change: number | null
  close: number | null
  previousClose: number | null
  changePercent: number | null
  priceDate: string
}

export interface CorporateEvent {
  id: string
  trnType: TrnType
  source: string
  assetId: string
  recordDate: string
  rate: number
  split: number
  payDate: string
}

export interface CorporateEventResponse {
  data: CorporateEvent
}

export interface CorporateEventsResponse {
  data: CorporateEvent[]
}

// A stored closing price: svc-data MarketData, as POST /prices/bulk returns it.
export interface StoredPrice {
  asset: { id: string }
  priceDate: string
  close: number
}

// svc-data POST /prices/bulk body: the prices on or before each requested date,
// keyed by that date.
export interface BulkPriceResponse {
  data: Record<string, StoredPrice[]>
}

// One stored closing price of an asset: svc-data PricePoint.
export interface PricePoint {
  priceDate: string // ISO date
  close: number
}

// svc-data GET /prices/{assetId}/history: the asset's stored prices between
// two dates, oldest first. No `data` envelope.
export interface PriceHistoryResponse {
  asset: { id: string; code: string; name?: string }
  prices: PricePoint[]
}
