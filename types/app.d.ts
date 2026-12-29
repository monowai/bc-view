import { Market, Portfolio, TrnInput } from "./beancounter"
import type {
  GroupByOption as GroupBy,
  ValueInOption as ValueIn,
} from "./constants"

interface TransactionUpload {
  portfolio: Portfolio
  row: string[]
  token?: string
}

interface FormatNumber {
  value: number | null | undefined // null is a figure that is not known
  scale?: number
  multiplier?: number
  defaultValue?: string // for undefined; null (not known) shows a dash
  symbol?: string // currency mark before the figure, and only before a figure
  suffix?: string // follows the figure, and only a figure ("%")
  isPublic?: boolean // If true, value is not hidden in privacy mode (e.g., percentages)
}

export interface DelimitedImport {
  hasHeader: boolean
  portfolio: Portfolio
  purge: boolean
  results: string[]
  token: string | undefined
}

export interface ValuationOption {
  label: string
  value: ValueIn
}

export interface ValuationOptions {
  valuationDefault: ValuationOption
  values: ValuationOption[]
}

export interface GroupOptions {
  groupDefault: GroupOption
  values: GroupOption[]
}

export interface GroupOption {
  label: string
  value: GroupBy
}

export type DisplayCurrencyMode = "PORTFOLIO" | "BASE" | "TRADE" | "CUSTOM"

export interface DisplayCurrencyOption {
  mode: DisplayCurrencyMode
  customCode?: string // Only used when mode is "CUSTOM"
}

export interface TradeDefaults {
  readonly onMarket: boolean
  setOffMarket(value: boolean): void
  readonly market: Market
  setMarket(market: Market): void
  readonly trnInput: TrnInput
  setTrnInput(value: TrnInput): void
}
export type IncomeLayout = "chart" | "calendar"

export interface HoldingDefaults {
  toggleHideEmpty(): void
  readonly valueIn: ValuationOption
  readonly groupBy: GroupOption
  setValueIn(value: ValuationOption): void
  readonly hideEmpty: boolean
  setGroupBy(value: GroupOption): void
  setAsAt(value: string): void
  readonly asAt: string
  readonly displayCurrency: DisplayCurrencyOption
  setDisplayCurrency(value: DisplayCurrencyOption): void
  /**
   * True when Cost/Gains are approximate due to FX conversion.
   * This happens when Display Currency differs from the Value In bucket.
   */
  readonly isCostApproximate: boolean
  readonly hasInitialized: boolean
  setHasInitialized(value: boolean): void
  readonly viewMode:
    "summary" | "table" | "cards" | "heatmap" | "income" | "chart"
  setViewMode(
    value: "summary" | "table" | "cards" | "heatmap" | "income" | "chart",
  ): void
  readonly incomePeriod: number
  setIncomePeriod(value: number): void
  readonly incomeLayout: IncomeLayout
  setIncomeLayout(value: IncomeLayout): void
}
