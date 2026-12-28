// Rebalance feature TypeScript types

// Enums
export type RebalanceScenario = "INVEST_CASH" | "REBALANCE"
export type ModelPlanStatus = "DRAFT" | "APPROVED"
/** Allocation method for distributing cash investments */
export type AllocationMethod = "TARGET_WEIGHT" | "RETURN_ADJUSTED"

// Model Types (new structure - Model is metadata only, weights are in Plans)
export interface ModelDto {
  id: string
  name: string
  objective?: string
  description?: string
  baseCurrency: string
  /** Risk profile 1 (lowest) – 5 (highest); shown as stars. */
  risk: number
  shared: boolean
  clientId?: string
  isOwner: boolean
  currentPlanId?: string
  currentPlanVersion?: number
  /**
   * Status of the plan `currentPlanId` points to ("DRAFT" | "APPROVED").
   * `null`/absent on a stale cache predating this field (svc-rebalance #55)
   * — callers gating on "has an approved plan" should treat that as
   * approved (backend only ever points `currentPlanId` at an APPROVED plan
   * today), not as a reason to hide the model.
   */
  currentPlanStatus?: ModelPlanStatus | null
  planCount: number
  createdAt: string
  updatedAt: string
}

export interface CreateModelRequest {
  name: string
  objective?: string
  description?: string
  baseCurrency?: string
  clientId?: string
  /** Risk profile 1 (lowest) – 5 (highest). */
  risk?: number
}

export interface UpdateModelRequest {
  name: string
  objective?: string
  description?: string
  baseCurrency?: string
  shared?: boolean
  /** Risk profile 1 (lowest) – 5 (highest). */
  risk?: number
}

// Plan Types (new structure)
export interface PlanAssetInput {
  assetId: string
  weight: number
  /** Asset code in MARKET:CODE format (e.g., NASDAQ:VOO) */
  assetCode?: string
  capturedPrice?: number
  priceCurrency?: string
  rationale?: string
  sortOrder?: number
}

export interface PlanAssetDto {
  id: string
  assetId: string
  assetCode?: string
  assetName?: string
  weight: number
  capturedPrice?: number
  priceCurrency?: string
  rationale?: string
  sortOrder: number
}

export interface PlanDto {
  id: string
  modelId: string
  modelName: string
  version: number
  description?: string
  status: ModelPlanStatus
  assets: PlanAssetDto[]
  cashWeight: number
  createdAt: string
  approvedAt?: string
  updatedAt: string
}

export interface CreatePlanRequest {
  description?: string
  sourcePlanId?: string // Copy weights from this plan if provided
  assets?: PlanAssetInput[] // Initial assets (e.g., from holdings)
}

export interface UpdatePlanRequest {
  description?: string
  assets?: PlanAssetInput[]
}

export interface PriceInput {
  assetId: string
  price: number
  currency: string
}

export interface UpdatePricesRequest {
  prices: PriceInput[]
}

// API Response Wrappers (new structure)
export interface ModelResponse {
  data: ModelDto
}

export interface ModelsResponse {
  data: ModelDto[]
}

export interface PlansResponse {
  data: PlanDto[]
}

// UI-specific Types
export interface AssetWeightWithDetails {
  assetId: string
  weight: number
  sortOrder?: number
  assetCode?: string
  assetName?: string
  currentValue?: number
  currentWeight?: number
  rationale?: string
  capturedPrice?: number
  priceCurrency?: string
}

export interface CreateModelFromHoldingsData {
  portfolioId: string
  portfolioCode: string
}

export type RebalanceAction = "BUY" | "SELL" | "HOLD"

// === Execution Types (persisted rebalance configurations) ===

export type ExecutionPlanStatus =
  "DRAFT" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED"

export type ExecutionMode = "REBALANCE" | "INVEST_CASH" | "AD_HOC"

/** What can be done with an execution now, apart from committing it */
export interface ExecutionActionsDto {
  /** Edit, refresh and delete */
  change: boolean
  /** When `change` opens, should nothing turn out to be booked */
  changeFrom: string | null
  /** The assets whose trade a commit can leave out */
  leaveOut: string[]
}

export interface ExecutionDto {
  id: string
  /** Null for AD_HOC mode (no model/plan behind the execution) */
  planId: string | null
  planVersion: number | null
  modelId: string | null
  modelName: string | null
  portfolioIds: string[]
  name?: string
  snapshotTotalValue: number
  snapshotCashValue: number
  totalPortfolioValue: number
  /**
   * Trade value at or below which an item is held rather than booked. Absent
   * from a backend that books every trade, whatever its size.
   */
  actionThreshold?: number
  /** Every amount of money in the execution is in this currency, bar `nativePrice` */
  currency: string
  status: ExecutionPlanStatus
  /** Absent from an older server, which takes changes to a draft only */
  actions?: ExecutionActionsDto
  mode: ExecutionMode
  /** Investment amount for INVEST_CASH mode */
  investmentAmount?: number
  /** When true, only considers positions from transactions tagged with this model's ID */
  filterByModel?: boolean
  items: ExecutionItemDto[]
  cashSummary: CashSummaryDto
  /** Assets held or wanted that have no price. Their value is in no total or weight here */
  unpricedAssets?: string[]
  /** True until every unpriced asset is priced or excluded. The server refuses to book it while true */
  incomplete?: boolean
  createdAt: string
  updatedAt: string
}

export interface ExecutionSummaryDto {
  id: string
  /** Null for AD_HOC mode (no model/plan behind the execution) */
  planId: string | null
  planVersion: number | null
  modelId: string | null
  modelName: string | null
  name?: string
  portfolioCount: number
  status: ExecutionPlanStatus
  /** Absent from an older server, which takes changes to a draft only */
  actions?: ExecutionActionsDto
  mode: ExecutionMode
  snapshotTotalValue: number
  currency: string
  createdAt: string
  updatedAt: string
}

export type PriceSource = "MARKET" | "PLAN" | "USER"

export interface ExecutionItemDto {
  id: string
  assetId: string
  assetCode?: string
  assetName?: string
  snapshotWeight: number
  snapshotValue: number
  snapshotQuantity: number
  /** Unit price in the execution's currency; null when not known */
  snapshotPrice?: number | null
  /** Unit price in `priceCurrency`, used for booking on commit; null when not known */
  nativePrice?: number | null
  /** The currency the asset trades in: that of `nativePrice` and of no other field */
  priceCurrency?: string
  /** Where the price came from. PLAN: no market price was found, so it may be old */
  priceSource?: PriceSource | null
  /** The day the price is for; for PLAN, the day the plan was approved */
  priceDate?: string | null
  planTargetWeight: number
  /** Plan weight moved by the asset's return. A share of the money in assets: these sum to 1 before any cash. */
  returnAdjustedTarget?: number | null
  effectiveTarget: number
  hasOverride: boolean
  deltaValue: number
  deltaQuantity: number
  action: RebalanceAction
  excluded: boolean
  locked: boolean
  transactionId?: string
  sortOrder: number
  /** Whether this item represents cash position */
  isCash?: boolean
  /** Rationale for why this asset is in the model */
  rationale?: string
  /**
   * Non-tradeable asset (e.g. CPF) the server always excludes from
   * execution — un-exclude requests are silently ignored server-side.
   * Optional so the UI degrades gracefully against a backend that hasn't
   * deployed the field yet; see the initial-excluded-at-load fallback in
   * `useRebalanceExecution`. Absent/undefined does NOT mean "not private" —
   * it means "unknown, use the fallback."
   */
  isPrivate?: boolean
  /** Held or wanted, but with no price: its value and weight are not known, and are not zero */
  unpriced?: boolean
}

export interface CashSummaryDto {
  /** Absent from a backend that does not state it: it is the execution's */
  currency?: string
  currentCash: number
  targetCash?: number
  cashFromSales: number
  cashForPurchases: number
  netImpact: number
  projectedCash: number
  projectedMarketValue: number
}

export interface CreateExecutionRequest {
  /** Required for REBALANCE/INVEST_CASH; omitted (and rejected if supplied) for AD_HOC */
  planId?: string
  portfolioIds: string[]
  name?: string
  /** Execution mode: REBALANCE (default), INVEST_CASH, or AD_HOC */
  mode?: ExecutionMode
  /** Amount of cash to invest (only used in INVEST_CASH mode) */
  investmentAmount?: number
  /** Cash to deploy/remove (only used in REBALANCE mode; defaults to 0) */
  cashDelta?: number
  /** When true, only consider positions from transactions tagged with this model's ID */
  filterByModel?: boolean
  /** Required for AD_HOC mode — the portfolio's report currency */
  currency?: string
  /** How to distribute cash across items: TARGET_WEIGHT (default) or RETURN_ADJUSTED. INVEST_CASH mode uses this. */
  allocationMethod?: AllocationMethod
}

export interface CommitExecutionRequest {
  /** Portfolio ID to create transactions for */
  portfolioId: string
  /** Transaction status: PROPOSED (default) or SETTLED */
  transactionStatus?: "PROPOSED" | "SETTLED"
  /** Broker for this portfolio's trades. Other portfolios use their own default. */
  brokerId?: string
  /** Assets not to be booked after all, once other trades are booked */
  leaveOut?: string[]
}

export interface CommitExecutionResponse {
  data: {
    transactionsCreated: number
    transactionIds: string[]
    portfolioId: string
    /** What bc-data warned about while booking. Missing from older servers */
    warnings?: string[]
  }
}

export interface UpdateExecutionRequest {
  name?: string
  /** Cash to deploy/remove, applied on top of the execution's existing items */
  cashDelta?: number
  itemUpdates?: ExecutionItemUpdate[]
}

export interface ExecutionItemUpdate {
  assetId: string
  effectiveTargetOverride?: number
  /** Go back to the calculated target; an absent override leaves it as it is */
  clearTargetOverride?: boolean
  excluded?: boolean
  /** Explicit share quantity override (e.g. INVEST_CASH preview edits) */
  quantity?: number
  /** Explicit price override (e.g. INVEST_CASH preview edits), in the execution's currency */
  price?: number
}

export interface ExecutionApiResponse {
  data: ExecutionDto
}

export interface ExecutionsApiResponse {
  data: ExecutionSummaryDto[]
}

// Models containing asset lookup types
export interface ModelWithPlanDto {
  modelId: string
  modelName: string
  planId: string
  planVersion: number
  targetWeight: number
  assetCode?: string
  assetName?: string
}

export interface ModelsContainingAssetResponse {
  data: ModelWithPlanDto[]
}
