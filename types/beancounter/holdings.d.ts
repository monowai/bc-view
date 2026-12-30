import { GroupByApiValue, ValueInOption as ValueIn } from "../constants"
import type { Asset, Currency } from "./asset"
import type { LeftOut } from "./leftOut"
import type { PriceData } from "./marketData"
import type { Portfolio } from "./portfolio"

type InEachView = Record<ValueIn, Total>

/** What one group comes to. Trade values in several currencies are in BASE. */
export interface GroupTotal {
  /** With what was sold out of. */
  all: InEachView
  /** Of what is still held alone; null when that is all of it. */
  held: InEachView | null
  /**
   * Of what is held and can be bought and sold, so without cash and property;
   * null when that is all that is held.
   */
  traded: InEachView | null
}

export type GroupTotals = Partial<
  Record<GroupByApiValue, Record<string, GroupTotal>>
>

// As returned from the server
export interface HoldingContract {
  portfolio: Portfolio
  isMixedCurrencies: boolean // Mixed trade currencies?
  asAt: string
  positions: Record<string, Position>
  totals: Record<ValueIn, Total>
  /** The totals of each group of holdings, by grouping and group key (as `getGroupKey` makes it). */
  groupTotals: GroupTotals
}

// The payload we render in the UI
export interface Holdings {
  holdingGroups: Record<string, HoldingGroup>
  currency: Currency
  portfolio: Portfolio
  valueIn: ValueIn
  /** The view the totals are in: BASE where trade currencies cannot be added. */
  totalsIn: ValueIn
  viewTotals: SubTotalValues
  totals: Total
  /** How many holdings the totals count that are sold out of and in no group. */
  soldHidden: number
}

export interface GroupKey {
  groupKey: string
}

// User defined grouping
export interface HoldingGroup {
  positions: Position[]
  subTotals: Record<ValueIn, SubTotalValues>
}

export interface Total {
  marketValue: number | null
  purchases: number | null
  sales: number | null
  cash: number | null
  income: number | null
  /** Null when a holding's gain is not known */
  gain: number | null
  irr: number | null
  currency: Currency
  gainOnDay: number | null
  /** What is worth now what gainOnDay is the change of. */
  gainOnDayValue: number | null
  /** gainOnDay in percentage points of the value before it. */
  gainOnDayPercent: number | null
  costValue: number | null
  realisedGain: number | null
  unrealisedGain: number | null
  /** Share of all that is held. */
  weight: number | null
  /** Holdings that some of the figures do not count. */
  leftOut: LeftOut[]
}

export interface HoldingValues {
  portfolio: Portfolio
  groupBy: string
  holdingGroup: HoldingGroup
  valueIn: ValueIn
}

/**
 * Per-bucket money values exactly as svc-position sends them
 * (jar-contracts `MoneyValues`). Every field has a server default, so all are
 * always present.
 */
export interface MoneyValues {
  currency: Currency
  dividends: number | null
  expenses: number | null
  costValue: number | null
  costBasis: number | null
  fees: number
  purchases: number | null
  sales: number | null
  marketValue: number | null
  /** Cash reserved for pending/unsettled settlement; marketValue + earmarked = nominal */
  earmarked: number | null
  weight: number | null
  /**
   * IRR of the current holding, since it opened or was re-bought after a
   * sell-out. Null when no rate fits its cash flows.
   */
  irr: number | null
  /** IRR over every holding cycle of the asset, closed round trips included */
  lifetimeIrr?: number | null
  /** Null when no money went in */
  roi: number | null
  priceData: PriceData
  averageCost: number | null
  realisedGain: number | null
  unrealisedGain: number | null
  /** Null when an amount had no rate to this currency */
  totalGain: number | null
  gainOnDay: number | null
  /** How far it moved on the day, as a fraction. Null when that is not known. */
  changeOnDayPercent: number | null
}

/** svc-position's {@link Total} of a group, or of all, by the names the columns have. */
export interface SubTotalValues {
  currency: Currency
  costValue: number | null
  marketValue: number | null
  dividends: number | null
  purchases: number | null
  sales: number | null
  realisedGain: number | null
  unrealisedGain: number | null
  /** Null when the gain of one of the holdings is not known */
  totalGain: number | null
  gainOnDay: number | null
  /** `gainOnDay` as a fraction of the value before it of what it counts. */
  changePercent: number | null
  /** What is worth now what `gainOnDay` is the change of. */
  gainOnDayValue: number | null
  weight: number | null
  /**
   * IRR of the group's holdings taken together, in the bucket (`valueIn`)
   * this subtotal belongs to, as svc-position works it out from their cash
   * flows. Null when there is none.
   */
  irr: number | null
  /** The holdings some of the figures do not count. */
  leftOut: LeftOut[]
}

export interface QuantityValues {
  sold: number
  purchased: number
  total: number
  precision: number
}

export interface PortfolioBreakdown {
  portfolioId: string
  portfolioCode: string
  portfolioName: string
  quantity: number
  held?: Record<string, number> // Broker name -> quantity within THIS portfolio
}

export interface PortfolioBreakdownData {
  asset: Asset
  breakdown: PortfolioBreakdown[]
}

export interface PriceChartData {
  asset: Asset
  currencySymbol: string
  portfolioId: string
}

export interface Position {
  asset: Asset
  moneyValues: Record<ValueIn, MoneyValues>
  quantityValues: QuantityValues
  dateValues: DateValues
  lastTradeDate: string
  roi: number
  held?: Record<string, number> // Broker name -> quantity held
  subAccounts?: Record<string, number>
  portfolioBreakdown?: PortfolioBreakdown[]
}

// ISO dates (yyyy-MM-dd); svc-position sends null until the event has happened
export interface DateValues {
  firstTransaction: string | null
  opened: string | null
  last: string | null
  closed: string | null
  lastDividend: string | null
}

export interface GroupedSubtotals {
  groupBy: string
  subTotals: Record<ValueIn, SubTotalValues>
  valueIn: ValueIn
}

export interface HoldingsInCurrency {
  holdings: Holdings
  valueIn: ValueIn
}

// One portfolio's holding of an asset, as bc-view's
// GET /api/assets/{id}/positions sends it. `portfolio` is null for a composite
// balance, `position` when svc-position sent none; `balance` is the quantity.
export interface AssetPosition {
  portfolio: Portfolio | null
  position: Position | null
  balance: number
}

export interface AssetPositionsResponse {
  data: AssetPosition[]
}
