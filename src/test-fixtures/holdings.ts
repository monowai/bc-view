import {
  Asset,
  AssetPosition,
  AssetPositionsResponse,
  Holdings,
  GroupTotal,
  HoldingContract,
  HoldingGroup,
  MoneyValues,
  Portfolio,
  PortfolioBreakdown,
  Position,
  QuantityValues,
  SubTotalValues,
  Total,
} from "types/beancounter"
import { GroupBy, ValueIn } from "@components/features/holdings/GroupByOptions"
import { USD, makeAsset } from "./asset"
import { makePortfolio } from "./portfolio"
import { propertyPathToApiValue } from "types/constants"

// `Money` is a position's per-bucket MoneyValues, in the shape svc-position sends.
type Money = MoneyValues

function makeMoneyValues(overrides: Partial<Money> = {}): Money {
  const { priceData: priceOverrides, ...rest } = overrides
  return {
    currency: USD,
    costValue: 10000,
    marketValue: 15000,
    unrealisedGain: 5000,
    realisedGain: 0,
    dividends: 0,
    expenses: 0,
    fees: 0,
    earmarked: 0,
    purchases: 10000,
    sales: 0,
    costBasis: 10000,
    averageCost: 100,
    irr: 0.2,
    roi: 0.5,
    weight: 0.25,
    totalGain: 5000,
    gainOnDay: 100,
    changeOnDayPercent: 0.0067,
    priceData: {
      close: 150,
      previousClose: 149,
      change: 1,
      changePercent: 0.0067,
      priceDate: "2024-01-15",
      ...priceOverrides,
    },
    ...rest,
  }
}

/** What a group or a view comes to, by the names the columns have. */
function makeSubTotalValues(
  overrides: Partial<SubTotalValues> = {},
): SubTotalValues {
  return {
    currency: USD,
    costValue: 10000,
    marketValue: 15000,
    dividends: 0,
    purchases: 10000,
    sales: 0,
    realisedGain: 0,
    unrealisedGain: 5000,
    totalGain: 5000,
    gainOnDay: 100,
    changePercent: 100 / 14900,
    gainOnDayValue: 15000,
    weight: 0.25,
    irr: 0.05,
    leftOut: [],
    ...overrides,
  }
}

function makeQuantityValues(
  overrides: Partial<QuantityValues> = {},
): QuantityValues {
  return {
    total: 100,
    purchased: 100,
    sold: 0,
    precision: 0,
    ...overrides,
  }
}

export interface MakePositionOptions {
  asset?: Asset
  moneyValues?: Partial<Money>
  /** Convenience: sets priceData.close (and previousClose if not overridden). */
  price?: number
  /** Build the same MoneyValues for these buckets (default: ["PORTFOLIO"]) */
  buckets?: ValueIn[]
  quantityValues?: Partial<QuantityValues>
  overrides?: Record<string, unknown>
}

export function makePosition(options: MakePositionOptions = {}): Position {
  const {
    asset = makeAsset(),
    moneyValues = {},
    price,
    buckets = [ValueIn.PORTFOLIO],
    quantityValues = {},
    overrides = {},
  } = options

  const money = makeMoneyValues({
    ...moneyValues,
    ...(price !== undefined && {
      priceData: {
        close: price,
        previousClose: price,
        change: 0,
        changePercent: 0,
        priceDate: "2024-01-15",
      },
    }),
  })
  const moneyByBucket: Record<string, Money> = {}
  for (const b of buckets) moneyByBucket[b] = money

  return {
    asset,
    moneyValues: moneyByBucket,
    quantityValues: makeQuantityValues(quantityValues),
    dateValues: {
      opened: "2023-01-01",
      last: "2024-01-15",
      closed: null,
      lastDividend: null,
    },
    lastTradeDate: "2024-01-15",
    roi: 0.5,
    ...overrides,
  } as unknown as Position
}

export interface MakeHoldingGroupOptions {
  positions?: Position[]
  subTotals?: Partial<SubTotalValues>
  buckets?: ValueIn[]
}

export function makeHoldingGroup(
  options: MakeHoldingGroupOptions = {},
): HoldingGroup {
  const {
    positions = [makePosition()],
    subTotals = {},
    buckets = [ValueIn.PORTFOLIO],
  } = options

  const money = makeSubTotalValues({
    marketValue: 15000,
    totalGain: 5000,
    gainOnDay: 100,
    weight: 1,
    ...subTotals,
  })
  const subTotalsByBucket: Record<string, SubTotalValues> = {}
  for (const b of buckets) subTotalsByBucket[b] = money

  return {
    positions,
    subTotals: subTotalsByBucket,
  } as unknown as HoldingGroup
}

export function makePortfolioBreakdown(
  overrides: Partial<PortfolioBreakdown> = {},
): PortfolioBreakdown {
  return {
    portfolioId: "p-1",
    portfolioCode: "TEST",
    portfolioName: "Test Portfolio",
    quantity: 100,
    ...overrides,
  }
}

export interface MakeHoldingsOptions {
  portfolio?: Portfolio
  holdingGroups?: Record<string, HoldingGroup>
  totals?: Partial<Holdings["totals"]>
  /**
   * Per-portfolio aggregate row consumed by `GrandTotal`. Pass `null` to
   * simulate the missing-totals branch.
   */
  viewTotals?: Partial<SubTotalValues> | null
  valueIn?: ValueIn
  soldHidden?: number
}

export function makeHoldings(options: MakeHoldingsOptions = {}): Holdings {
  const {
    portfolio = makePortfolio(),
    holdingGroups = { Equity: makeHoldingGroup() },
    totals = {},
    viewTotals,
    valueIn = ValueIn.PORTFOLIO,
    soldHidden = 0,
  } = options

  return {
    holdingGroups,
    currency: portfolio.currency,
    portfolio,
    valueIn,
    totalsIn: valueIn,
    // Passing null intentionally produces a Holdings with no viewTotals so
    // tests can exercise the missing-totals branch. The outer
    // `as unknown as Holdings` cast covers this deliberate type bypass.
    viewTotals:
      viewTotals === null
        ? undefined
        : makeSubTotalValues({
            currency: portfolio.currency,
            // A view total spans every group, so its weight is the whole.
            weight: 1,
            ...viewTotals,
          }),
    totals: {
      marketValue: 15000,
      purchases: 10000,
      sales: 0,
      cash: 0,
      income: 0,
      gain: 5000,
      irr: 0.2,
      currency: portfolio.currency,
      leftOut: [],
      ...totals,
    },
    soldHidden,
  } as unknown as Holdings
}

/** A total svc-position sends: of nothing, but for `figures`. */
export function makeTotal(figures: Partial<Total> = {}): Total {
  return {
    currency: USD,
    marketValue: 0,
    purchases: 0,
    sales: 0,
    cash: 0,
    income: 0,
    gain: 0,
    irr: null,
    gainOnDay: 0,
    gainOnDayValue: figures.marketValue ?? 0,
    gainOnDayPercent: null,
    costValue: 0,
    realisedGain: 0,
    unrealisedGain: 0,
    weight: null,
    leftOut: [],
    ...figures,
  }
}

const inEveryView = (figures: Partial<Total>): Record<ValueIn, Total> => {
  const total = makeTotal(figures)
  return { TRADE: total, PORTFOLIO: total, BASE: total }
}

/** What svc-position sends of one group; `held` and `traded` where they differ. */
export function makeGroupTotal(
  all: Partial<Total>,
  part: { held?: Partial<Total>; traded?: Partial<Total> } = {},
): GroupTotal {
  return {
    all: inEveryView(all),
    held: part.held ? inEveryView(part.held) : null,
    traded: part.traded ? inEveryView(part.traded) : null,
  }
}

export interface MakeContractOptions {
  portfolio?: Portfolio
  total?: Partial<Total>
  /** By the key of each group of `groupBy`. */
  groups?: Record<string, GroupTotal>
  groupBy?: GroupBy
  isMixedCurrencies?: boolean
}

/** svc-position's answer: `positions`, and totals that are said, not added up. */
export function makeContract(
  positions: Position[],
  {
    portfolio = makePortfolio(),
    total = {},
    groups = {},
    groupBy = GroupBy.ASSET_CLASS,
    isMixedCurrencies = false,
  }: MakeContractOptions = {},
): HoldingContract {
  return {
    portfolio,
    isMixedCurrencies,
    asAt: "today",
    positions: Object.fromEntries(positions.map((p) => [p.asset.code, p])),
    totals: inEveryView(total),
    groupTotals: { [propertyPathToApiValue(groupBy)]: groups },
  }
}

/** One portfolio's holding of an asset; svc-position sent no position. */
export function makeAssetPosition(
  overrides: Partial<AssetPosition> = {},
): AssetPosition {
  return {
    portfolio: makePortfolio(),
    position: null,
    balance: 100,
    ...overrides,
  }
}

/** bc-view `GET /api/assets/{id}/positions`. */
export function makeAssetPositionsResponse(
  positions: AssetPosition[] = [makeAssetPosition()],
): AssetPositionsResponse {
  return { data: positions }
}
