import { TradeFormData, Transaction, TrnTradeSummary } from "types/beancounter"
import { stripOwnerPrefix } from "@lib/assets/assetUtils"
import { todayIso } from "@lib/formatters"
import { TRN_STATUS } from "types/constants"

// Cash transaction types
type CashTrnType = "DEPOSIT" | "WITHDRAWAL" | "FX"

// Parameters for building a cash transaction row
export interface CashRowParams {
  type: CashTrnType
  currency: string
  amount: number // Absolute value - sign is determined by type
  tradeDate?: string // Defaults to today
  comments?: string
  batchId?: string // Defaults to generated from date
  market?: string // Defaults to "CASH", use "PRIVATE" for bank accounts
  assetCode?: string // Asset code, defaults to currency
}

// Build a cash transaction row array for import
export const buildCashRow = (params: CashRowParams): string[] => {
  const {
    type,
    currency,
    amount,
    tradeDate = todayIso(),
    comments = "",
    batchId = generateBatchId(),
    market = "CASH",
    assetCode,
  } = params

  const asset = assetCode || currency

  return [
    batchId, // batchId
    "", // callerId (empty)
    type, // type (DEPOSIT/WITHDRAWAL/FX)
    market, // market (CASH or PRIVATE for bank accounts)
    asset, // asset (currency code or account code)
    "", // name (empty)
    "", // cashAccount (empty)
    currency, // cashCurrency
    tradeDate, // tradeDate
    String(Math.abs(amount)), // quantity (absolute - backend enforces sign based on type)
    "", // baseRate (empty)
    currency, // tradeCurrency
    "", // price (empty for cash)
    "", // fees (empty)
    "", // portfolioRate (empty)
    "", // tradeAmount (empty)
    String(Math.abs(amount)), // cashAmount (absolute - backend enforces sign based on type)
    comments, // comments
  ]
}

// Finer than any currency's minor unit, so rounding only strips float noise.
const CASH_ADJUSTMENT_DECIMALS = 8

// Calculate the cash adjustment needed to reach a target balance
export interface CashBalanceAdjustment {
  type: CashTrnType
  amount: number // Absolute value
  newBalance: number
}

export const calculateCashAdjustment = (
  currentBalance: number,
  targetBalance: number,
): CashBalanceAdjustment => {
  const diff = targetBalance - currentBalance
  return {
    type: diff >= 0 ? "DEPOSIT" : "WITHDRAWAL",
    // Round away float noise (155.2 - 100 = 55.19999999999999).
    amount: Number(Math.abs(diff).toFixed(CASH_ADJUSTMENT_DECIMALS)),
    newBalance: targetBalance,
  }
}

export interface TradeImport {
  batchId: string
  type: string
  market: string
  asset: string
  cashAccount: string // Asset ID for specific settlement account (e.g., bank account)
  cashCurrency: string // Currency code for settlement
  tradeDate: string
  quantity: number
  tradeCurrency: string
  price: number
  fees: number
  cashAmount: number
  comments: string
  status: string
  brokerId: string // Broker ID for the trade
}

const PROCEEDS_TYPES = ["SELL", "DIVI"]

export const calculateTradeAmount = (
  quantity: number,
  price: number,
  tax: number,
  fees: number,
  type: string,
): number => {
  const qty = Number(quantity)
  const prc = Number(price)
  const tx = Number(tax)
  const fee = Number(fees)
  // Proceeds (a sale, a dividend) are net of tax and fees; a purchase costs both on top.
  return PROCEEDS_TYPES.includes(type)
    ? qty * prc - tx - fee
    : qty * prc + fee + tx
}

/**
 * Calculate the weight (%) a trade would represent in the portfolio.
 * For BUY: tradeAmount / portfolioMarketValue
 * For SELL: tradeAmount / portfolioMarketValue (shows reduction)
 */
export const calculateTradeWeight = (
  tradeAmount: number,
  portfolioMarketValue: number,
): number => {
  if (portfolioMarketValue <= 0) return 0
  return (Math.abs(tradeAmount) / portfolioMarketValue) * 100
}

/**
 * Calculate the new position weight after a SELL trade.
 * Uses the initial quantity (total held) and the quantity being sold.
 */
export const calculateNewPositionWeight = (
  initialQuantity: number,
  sellQuantity: number,
  price: number,
  portfolioMarketValue: number,
): number => {
  if (portfolioMarketValue <= 0 || initialQuantity <= 0) return 0
  const remainingQuantity = Math.max(0, initialQuantity - sellQuantity)
  const remainingValue = remainingQuantity * price
  return (remainingValue / portfolioMarketValue) * 100
}

// ensures the cash amount is correctly signed for supplied Transaction Type
export const calculateCashAmount = (data: TradeFormData): number => {
  if (data.type.value === "SPLIT") {
    return 0
  }
  // EXPENSE: the user-entered tradeAmount is the cash debit
  if (data.type.value === "EXPENSE") {
    return -(data.tradeAmount || 0)
  }
  // INCOME: the user-entered tradeAmount is the cash credit
  if (data.type.value === "INCOME") {
    return data.tradeAmount || 0
  }
  // For FX trades, use cashAmount (the buy amount calculated from FX rate)
  // For other CASH market transactions, use quantity
  const cashAmount =
    data.type.value === "FX"
      ? (data.cashAmount ?? 0)
      : data.market === "CASH"
        ? data.quantity
        : (data.cashAmount ?? 0)
  return data.type.value === "WITHDRAWAL" || data.type.value === "BUY"
    ? -Math.abs(cashAmount)
    : Math.abs(cashAmount)
}

export const generateBatchId = (date: Date = new Date()): string => {
  return `${date.getFullYear()}${("0" + (date.getMonth() + 1)).slice(-2)}${("0" + date.getDate()).slice(-2)}`
}

// Function to convert TradeFormData into TradeImport
export const convertToTradeImport = (data: TradeFormData): TradeImport => {
  const batchDate = new Date()
  const batchId = generateBatchId(batchDate)
  // Determine tradeCurrency, defaulting to cashCurrency if missing/empty
  let tradeCurrency =
    data.tradeCurrency && data.tradeCurrency.value
      ? data.tradeCurrency.value
      : ""
  const cashCurrency =
    data.cashCurrency && data.cashCurrency.value ? data.cashCurrency.value : ""
  if (!tradeCurrency && cashCurrency) {
    tradeCurrency = cashCurrency
  }
  const comments = data.comments ? data.comments : ""

  // Settlement account: use currency from settlementAccount if available
  const settlementCurrency = data.settlementAccount?.currency || ""
  const finalCashCurrency = settlementCurrency || cashCurrency || tradeCurrency

  // CashAccount is the asset ID for a specific settlement account (bank account, etc.)
  // Empty string means use generic Cash Balance based on cashCurrency.
  // For PRIVATE/TRADE market cash transactions without an explicit settlement account,
  // settle to the same asset (the bank/trade account itself).
  const cashAccount =
    data.settlementAccount?.value ||
    (data.market === "PRIVATE" || data.market === "TRADE"
      ? stripOwnerPrefix(data.asset)
      : "")

  const cashAmount = calculateCashAmount(data)
  const isExpense = data.type.value === "EXPENSE"
  const isIncome = data.type.value === "INCOME"
  const isSimpleAmount = isExpense || isIncome
  const rawAsset: string =
    data.market === "CASH"
      ? data.tradeCurrency && data.tradeCurrency.value
        ? data.tradeCurrency.value
        : ""
      : data.asset
  // Strip owner prefix from private asset codes (e.g., "userId.APT" → "APT")
  const asset = stripOwnerPrefix(rawAsset)

  // EXPENSE/INCOME: quantity is 1, price is the amount (form hides qty/price fields)
  const qty: number = isSimpleAmount
    ? 1
    : data.market === "CASH"
      ? (data.cashAmount ?? 0)
      : (data.quantity ?? 0)

  // Default to SETTLED if status not provided
  const status = data.status?.value ?? TRN_STATUS.SETTLED

  // Broker ID for the trade
  const brokerId = data.brokerId ?? ""

  return {
    batchId,
    type: data.type.value,
    market: data.market,
    asset: asset,
    cashAccount,
    cashCurrency: finalCashCurrency,
    tradeDate: data.tradeDate,
    quantity: qty,
    tradeCurrency,
    price: isSimpleAmount ? data.tradeAmount || 0 : data.price,
    fees: data.fees,
    cashAmount,
    comments,
    status,
    brokerId,
  }
}

// Updated getTradeRow to use TradeImport object
// CSV columns: Batch,CallerId,Type,Market,Code,Name,CashAccount,CashCurrency,Date,Quantity,BaseRate,TradeCurrency,Price,Fees,PortfolioRate,TradeAmount,CashAmount,Comments,Status,Broker[,SubAccounts,CostDate]
export const getTradeRow = (data: TradeFormData): string => {
  const tradeImport = convertToTradeImport(data)
  const row = `${tradeImport.batchId},,${tradeImport.type},${tradeImport.market},${tradeImport.asset},,${tradeImport.cashAccount},${tradeImport.cashCurrency},${tradeImport.tradeDate},${tradeImport.quantity},,${tradeImport.tradeCurrency},${tradeImport.price},${tradeImport.fees},,,${tradeImport.cashAmount},${tradeImport.comments},${tradeImport.status},${tradeImport.brokerId}`
  // The cost date is the optional column after SubAccounts.
  return hasCostDate(data.type.value) && data.costDate
    ? `${row},,${data.costDate}`
    : row
}

// Updated getCashRow to use TradeImport object
// CSV columns: Batch,CallerId,Type,Market,Code,Name,CashAccount,CashCurrency,Date,Quantity,BaseRate,TradeCurrency,Price,Fees,PortfolioRate,TradeAmount,CashAmount,Comments,Status,Broker
export const getCashRow = (data: TradeFormData): string => {
  const tradeImport = convertToTradeImport(data)

  // For FX trades, the format is different:
  // - Type: FX_BUY
  // - Code: Buy asset code (for bank accounts, just the account code like "SCB-USD")
  // - CashAccount: Sell asset code when selling from a bank account (e.g., "SCB-SGD")
  // - CashCurrency: Sell currency code (e.g., "SGD")
  // - Quantity: Buy amount (cashAmount)
  // - TradeCurrency: Buy currency code (e.g., "USD", not the asset code)
  // - CashAmount: Negative sell amount
  if (data.type.value === "FX") {
    const sellAmount = data.quantity ?? 0
    const buyAmount = data.cashAmount ?? 0
    // Use the actual currency code from tradeCurrency, not the asset code
    // For currencies, tradeCurrency.currency equals tradeCurrency.value
    // For bank accounts, tradeCurrency.currency is the account's currency (e.g., "USD")
    const sellCurrency =
      data.tradeCurrency?.currency || tradeImport.tradeCurrency
    // buyAssetCode is the asset code for the Code field (e.g., "SCB-USD")
    const buyAssetCode = tradeImport.cashCurrency
    // buyCurrency is the actual currency for the TradeCurrency field (e.g., "USD")
    const buyCurrency = data.cashCurrency?.currency || tradeImport.cashCurrency

    // For FX between bank accounts, the sell asset CODE goes in CashAccount field
    // The backend will look it up by code (or UUID for backward compatibility)
    // If sell side is a bank account (market is PRIVATE), use the asset code
    // Otherwise (selling from generic cash balance), leave CashAccount empty
    const sellAssetCode = data.market === "PRIVATE" ? data.asset || "" : ""

    // The Market column describes the BUY asset (the Code column), so it must
    // come from the buy side, not tradeImport.market (the sell side). Using the
    // sell market resolved a phantom <sellMarket>/<buyCode> asset (e.g.
    // PRIVATE/USD) when buying into a different-market account, so the buy-side
    // balance never appeared. When the buy option carries no market (user left
    // the default Buy Currency), fall back to CASH — buying a currency lands in
    // a generic cash balance — NEVER the sell market.
    const buyMarket = data.cashCurrency?.market || "CASH"

    const comment = `Buy ${buyCurrency}/Sell ${sellCurrency}`
    return `${tradeImport.batchId},,FX_BUY,${buyMarket},${buyAssetCode},,${sellAssetCode},${sellCurrency},${tradeImport.tradeDate},${buyAmount},,${buyCurrency},1,${tradeImport.fees},,,-${sellAmount},${comment},${tradeImport.status},${tradeImport.brokerId}`
  }

  return `${tradeImport.batchId},,${tradeImport.type},${tradeImport.market},${tradeImport.asset},,${tradeImport.cashAccount},${tradeImport.cashCurrency},${tradeImport.tradeDate},${tradeImport.cashAmount},,${tradeImport.tradeCurrency},${tradeImport.price},${tradeImport.fees},,,${tradeImport.cashAmount},${tradeImport.comments},${tradeImport.status},${tradeImport.brokerId}`
}

// Trade types that do not affect cash balances
const NO_CASH_IMPACT_TYPES = ["ADD", "REDUCE", "SPLIT"]

/**
 * Returns true if the trade type affects cash (BUY, SELL, DIVI, EXPENSE, etc).
 * ADD, REDUCE, and SPLIT do not impact cash.
 */
export const hasCashImpact = (tradeType: string): boolean =>
  !NO_CASH_IMPACT_TYPES.includes(tradeType)

/** Returns true if the trade type is EXPENSE */
export const isExpenseType = (tradeType: string): boolean =>
  tradeType === "EXPENSE"

/** Returns true if the trade type is INCOME */
export const isIncomeType = (tradeType: string): boolean =>
  tradeType === "INCOME"

/** Returns true if the trade type uses simplified amount-only form (hides qty/price/broker) */
export const isSimpleAmountType = (tradeType: string): boolean =>
  tradeType === "EXPENSE" || tradeType === "INCOME"

/** Returns true if the trade type is a cash-account movement with no broker (DEPOSIT/WITHDRAWAL). */
const isCashMovementType = (tradeType: string): boolean =>
  tradeType === "DEPOSIT" || tradeType === "WITHDRAWAL"

/** Returns true if the trade type accepts a broker (excludes simple-amount and cash-movement types). */
export const acceptsBroker = (tradeType: string): boolean =>
  !isSimpleAmountType(tradeType) && !isCashMovementType(tradeType)

/** Returns true if the trade type adds to a position (BUY, ADD, DIVI, INCOME) */
export const isBuySide = (tradeType: string): boolean =>
  ["BUY", "ADD", "DIVI", "INCOME"].includes(tradeType)

/** Returns true if the trade type removes from a position (SELL, REDUCE, EXPENSE) */
export const isSellSide = (tradeType: string): boolean =>
  ["SELL", "REDUCE", "EXPENSE"].includes(tradeType)

/** The cash legs svc-data posts to settle a trade carry this provider. */
const AUTO_SETTLE_PROVIDER = "BC-AUTO"

/** An auto-settle WITHDRAWAL or DEPOSIT: edited through the trade it settles. */
export const isAutoSettleLeg = (trn?: {
  callerRef?: { provider?: string } | null
}): boolean => trn?.callerRef?.provider === AUTO_SETTLE_PROVIDER

/** Only an ADD carries a cost date: when it was paid for, if before the trade date */
export const hasCostDate = (tradeType?: string): boolean => tradeType === "ADD"

/** Returns true if the trade type is a non-cash position adjustment (ADD, REDUCE) */
export const isPositionAdjustment = (tradeType: string): boolean =>
  tradeType === "ADD" || tradeType === "REDUCE"

/**
 * UI color scheme for a trade type.
 * Encapsulates all trade-type → color mapping in one place.
 */
export interface TradeColorScheme {
  bg: string
  border: string
  text: string
}

const ADJUST_SCHEME: TradeColorScheme = {
  bg: "bg-blue-50",
  border: "border-blue-100",
  text: "text-blue-600",
}
const OUT_SCHEME: TradeColorScheme = {
  bg: "bg-red-50",
  border: "border-red-100",
  text: "text-red-600",
}
const IN_SCHEME: TradeColorScheme = {
  bg: "bg-emerald-50",
  border: "border-emerald-100",
  text: "text-emerald-700",
}

export const getTradeColorScheme = (tradeType: string): TradeColorScheme => {
  if (isPositionAdjustment(tradeType)) return ADJUST_SCHEME
  if (isSellSide(tradeType)) return OUT_SCHEME
  return IN_SCHEME
}

/** The same colours for money moving into or out of a cash account. */
export const getCashFlowColorScheme = (flow: "in" | "out"): TradeColorScheme =>
  flow === "out" ? OUT_SCHEME : IN_SCHEME

/**
 * Qty/Price input panel tint — lighter variant for the trade form input area.
 * Only used for non-simple types (BUY/SELL/ADD/REDUCE).
 */
export const getQtyPriceTint = (tradeType: string): string => {
  if (isBuySide(tradeType)) {
    return "bg-emerald-50/50 border border-emerald-100"
  }
  if (isSellSide(tradeType)) {
    return "bg-red-50/50 border border-red-100"
  }
  return ""
}

/**
 * Extract the currency code from an asset object.
 * CASH market assets use their code as the currency.
 * Other assets check accountingType, then priceSymbol, then market.currency.code.
 */
export const getAssetCurrency = (assetData: {
  code: string
  accountingType?: { currency?: { code?: string } }
  priceSymbol?: string
  market: { code: string; currency?: { code: string } }
}): string => {
  if (assetData.market?.code === "CASH") {
    return assetData.code
  }
  return (
    assetData.accountingType?.currency?.code ||
    assetData.priceSymbol ||
    assetData.market?.currency?.code ||
    ""
  )
}

// Markets that hold no listed securities: never a default for a new trade.
const NON_EXCHANGE_MARKETS = new Set(["PRIVATE", "CASH"])

/**
 * The market a new trade opens on. The user's preferred market wins when it
 * is listed; otherwise the first exchange whose currency matches the
 * portfolio's, else "US". PRIVATE and CASH never match on currency: svc-data
 * gives PRIVATE no currency of its own, so it reads as USD and is listed first.
 */
export const resolveDefaultMarket = (
  preferredMarket: string | undefined,
  currencyCode: string,
  markets: { code: string; currency: { code: string } }[],
): string => {
  if (preferredMarket && markets.some((m) => m.code === preferredMarket)) {
    return preferredMarket
  }
  const match = markets.find(
    (m) =>
      !NON_EXCHANGE_MARKETS.has(m.code) && m.currency.code === currencyCode,
  )
  return match?.code || "US"
}

export const convert = (tradeFormData: TradeFormData): string => {
  // FX transactions always use getCashRow which handles FX -> FX_BUY conversion
  if (tradeFormData.type.value === "FX") {
    return getCashRow(tradeFormData)
  }
  return tradeFormData.market === "CASH"
    ? getCashRow(tradeFormData)
    : getTradeRow(tradeFormData)
}

export interface TradeGroupTotals {
  quantity: number
  tradeAmount: number
  cashAmount: number
  fees: number
  tax: number
}

/**
 * Accumulate the display totals for a collection of trades on one asset.
 *
 * A BALANCE transaction states the absolute position held as at its trade date
 * (it has no cash impact), so the running quantity must RESET to the BALANCE
 * quantity rather than add to the prior sum. Trades dated on/after the most
 * recent BALANCE then accumulate on top of it. Input order is irrelevant — the
 * trades endpoint returns newest-first, so we sort chronologically before
 * folding. cashAmount/fees/tax are plain sums; tradeAmount may reset on a
 * value-bearing BALANCE (see below).
 *
 * Same-date ordering is by trade kind, because a BALANCE is the authoritative
 * position as at end of its trade date:
 *   1. plain trades (BUY/SELL/DIVI…) — subsumed by an end-of-day BALANCE
 *   2. BALANCE — resets the running position to its stated figure
 *   3. position adjustments (ADD/REDUCE) — applied on top of the BALANCE
 * So a same-date BUY is overridden by the BALANCE, while a same-date ADD (e.g. a
 * CPF contribution recorded alongside the statement) accumulates on top of it.
 * Input order is irrelevant — the trades endpoint returns newest-first.
 *
 * A BALANCE that carries a value (non-zero tradeAmount) is a value snapshot, so
 * it resets the running tradeAmount the same way it resets quantity; a
 * value-less BALANCE leaves the cash-flow sum untouched. Other cash-side totals
 * (cashAmount/fees/tax) are plain sums — a BALANCE has no cash impact.
 */
const sameDateRank = (trnType: string): number =>
  trnType === "BALANCE" ? 1 : isPositionAdjustment(trnType) ? 2 : 0

/**
 * A rendered group of an asset's trades in the drill-down: a broker (single
 * portfolio) or a portfolio+broker pair (aggregated multi-portfolio view).
 */
export interface TradeGroup {
  id: string
  label: string // broker name, or "No Account"
  sortName: string
  summaryId: string // key into the server summary's split-adjusted quantity
  portfolioCode?: string // set only in the aggregated view
  transactions: Transaction[]
  totals: TradeGroupTotals
}

/**
 * Build the drill-down groups for an asset's trades.
 *
 * Single-portfolio view groups by broker. The aggregated (multi-portfolio)
 * view groups by portfolio AND broker, so a broker's slice of an asset is
 * never hidden inside a portfolio that happens to share a broker's name.
 *
 * The split-adjusted quantity is authoritative from the server summary (a
 * SPLIT row carries the ratio, not shares): keyed by broker id for the single
 * view, or by "portfolioId|brokerId" (the portfolio group's broker sub-total)
 * for the aggregated view. "" is the server's "No Account" key.
 */
export const buildTradeGroups = (
  transactions: Transaction[],
  isMulti: boolean,
  summary?: TrnTradeSummary,
): TradeGroup[] => {
  if (!transactions || transactions.length === 0) return []

  const summaryQty = new Map<string, number>()
  summary?.groups.forEach((g) => {
    if (isMulti) {
      g.subTotals?.forEach((s) =>
        summaryQty.set(`${g.groupId}|${s.groupId}`, s.quantity),
      )
    } else {
      summaryQty.set(g.groupId, g.quantity)
    }
  })

  const acc: Record<string, Omit<TradeGroup, "totals">> = {}
  transactions.forEach((trn) => {
    const brokerId = trn.broker?.id || ""
    const brokerName = trn.broker?.name || "No Account"
    if (isMulti) {
      const pid = trn.portfolio?.id || "__no_portfolio__"
      const pCode = trn.portfolio?.code || "Unknown Portfolio"
      const key = `${pid}|${brokerId}`
      if (!acc[key]) {
        acc[key] = {
          id: key,
          label: brokerName,
          // Cluster by portfolio, then broker; "No Account" (~) sorts last
          // within its portfolio.
          sortName: `${pCode} ${trn.broker ? brokerName : "~"}`,
          summaryId: `${pid}|${brokerId}`,
          portfolioCode: pCode,
          transactions: [],
        }
      }
      acc[key].transactions.push(trn)
    } else {
      const key = trn.broker?.id || "__no_broker__"
      if (!acc[key]) {
        acc[key] = {
          id: key,
          label: brokerName,
          sortName: trn.broker ? brokerName : "",
          summaryId: brokerId,
          transactions: [],
        }
      }
      acc[key].transactions.push(trn)
    }
  })

  return Object.values(acc)
    .map((group) => {
      const totals = computeTradeGroupTotals(group.transactions)
      const authQuantity = summaryQty.get(group.summaryId)
      return {
        ...group,
        totals:
          authQuantity !== undefined
            ? { ...totals, quantity: authQuantity }
            : totals,
      }
    })
    .sort((a, b) => {
      // Named groups first (alphabetically), unnamed ("No Account") last.
      if (!a.sortName && b.sortName) return 1
      if (a.sortName && !b.sortName) return -1
      // Code-unit order, not localeCompare: the aggregated view's "~" sentinel
      // (No Broker last within a portfolio) is punctuation that localeCompare
      // ignores, which would re-order the groups.
      if (a.sortName < b.sortName) return -1
      if (a.sortName > b.sortName) return 1
      return 0
    })
}

export const computeTradeGroupTotals = (
  transactions: Transaction[],
): TradeGroupTotals =>
  [...transactions]
    .sort((a, b) => {
      const byDate = a.tradeDate.localeCompare(b.tradeDate)
      if (byDate !== 0) return byDate
      return sameDateRank(a.trnType) - sameDateRank(b.trnType)
    })
    .reduce<TradeGroupTotals>(
      (totals, trn) => {
        const isBalance = trn.trnType === "BALANCE"
        const tradeAmount = trn.tradeAmount || 0
        return {
          quantity: isBalance
            ? trn.quantity || 0
            : totals.quantity + (trn.quantity || 0),
          tradeAmount:
            isBalance && tradeAmount !== 0
              ? tradeAmount
              : totals.tradeAmount + tradeAmount,
          cashAmount: totals.cashAmount + (trn.cashAmount || 0),
          fees: totals.fees + (trn.fees || 0),
          tax: totals.tax + (trn.tax || 0),
        }
      },
      { quantity: 0, tradeAmount: 0, cashAmount: 0, fees: 0, tax: 0 },
    )
