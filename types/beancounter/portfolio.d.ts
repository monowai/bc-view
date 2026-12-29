import type { Currency, CurrencyOption } from "./asset"
import type { Total } from "./holdings"
import type { LeftOut } from "./leftOut"
import type { SystemUser } from "./user"

export interface Portfolio {
  id: string
  code: string
  name: string
  active?: boolean // Defaults to true if not specified
  currency: Currency
  base: Currency
  owner?: SystemUser
  marketValue: number | null
  irr: number | null
  gainOnDay?: number | null
  /**
   * What gainOnDay is the change of: marketValue without the balances restated
   * that day. Null or absent when stored by an older svc-position.
   */
  gainOnDayValue?: number | null
  /**
   * What the figures above do not count: marketValue is the known part of what
   * is held. Null when the last valuation left nothing out; absent from an
   * older svc-data.
   */
  leftOut?: LeftOut[] | null
  assetClassification?: Record<string, number>
  valuedAt?: string // ISO date string (YYYY-MM-DD) - market data date
  lastUpdated?: string // ISO timestamp - when system updated the values
  // Funding portfolio for cash auto-settle. Overrides owner.cashPortfolioId.
  // undefined (or absent) disables auto-settle for this portfolio.
  cashPortfolioId?: string
  // The brokerage account a new trade or an import in this portfolio starts
  // at. null or absent: none.
  defaultBrokerId?: string | null
}

export interface PortfolioResponse {
  data: Portfolio
}

export interface PortfolioResponses {
  data: Portfolio[]
}

export interface PortfolioRequest {
  code: string
  name: string
  currency: string
  base: string
  active?: boolean
  cashPortfolioId?: string
  // On update, null clears it; the editor sends it on every save.
  defaultBrokerId?: string | null
}

export interface PortfolioRequests {
  data: PortfolioRequest[]
}

export interface PortfolioSummary {
  totals: Total
  currency: Currency
}

export interface PortfolioInput {
  code: string
  name: string
  currency: CurrencyOption
  base: CurrencyOption
  active?: boolean
  cashPortfolioId?: string
  defaultBrokerId?: string | null
}
