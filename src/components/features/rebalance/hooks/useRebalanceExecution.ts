import { useState, useCallback, useMemo, useEffect, useRef } from "react"
import useSwr from "swr"
import { simpleFetcher, accountsKey } from "@utils/api/fetchHelper"
import { toErrorMessage } from "@lib/formatters"
import { resolveBrokerCashAssetId } from "@utils/trns/tradeFormHelpers"
import { parseWarnings } from "@utils/trns/tradeSubmit"
import {
  ExecutionDto,
  ExecutionItemDto,
  ExecutionItemUpdate,
  CommitExecutionRequest,
} from "types/rebalance"
import { Asset, BrokerWithAccounts, TrnStatus } from "types/beancounter"
import { TRN_STATUS } from "types/constants"
import {
  commitExecution,
  createExecution,
  getExecution,
  refreshExecution,
  updateExecution,
} from "@utils/api/client/rebalance"
import { brokersWithAccountsKey } from "@utils/api/client/brokers"

// --- Public types ---

export interface DisplayItem extends ExecutionItemDto {
  effectiveTarget: number
  deltaValue: number
  deltaQuantity: number
  isExcluded: boolean
  isCash: boolean
  /**
   * The target weight this row was seeded with when the execution was
   * loaded/created (or last refreshed) — captured once and held stable
   * across the session regardless of subsequent edits. This is the "original"
   * a per-row reset returns to; distinct from `planTargetWeight` (the
   * model's static target, unaffected by return-adjustment or prior
   * overrides on a reloaded execution).
   */
  originalTarget: number
  /** snapshotValue + deltaValue (cash row: projected cash, clamped to >= 0) */
  projectedValue: number
  /**
   * projectedValue / projectedTotal, as a decimal (e.g. 0.2381). `null` for
   * excluded rows (incl. server-auto-excluded PRIVATE/CPF assets) — they sit
   * outside the projected-total denominator, same as PRIVATE sits outside
   * the server's snapshotWeight denominator, so a weight against it isn't
   * meaningful.
   */
  projectedWeight: number | null
  /**
   * True when this row must never be flipped by the select-all bulk toggle:
   * either the server has explicitly marked it `isPrivate` (e.g. CPF — a
   * server-side lock makes un-exclude a no-op anyway, so the UI must never
   * imply otherwise), or — transitionally, against a backend that hasn't
   * deployed `isPrivate` yet (`isPrivate === undefined` on every item) — it
   * arrived excluded=true in the server payload when the execution was
   * loaded. Does NOT disable the per-row checkbox by itself; only
   * `isPrivate === true` does that (see the page component).
   */
  isImmune: boolean
}

export interface CashSummary {
  currentMarketValue: number
  currentCash: number
  targetCash: number
  cashFromSales: number
  cashForPurchases: number
  /** cashFromSales - cashForPurchases + (currentCash - targetCash); negative means the rebalance needs new deposited cash */
  netImpact: number
  /** currentCash + cashFromSales - cashForPurchases, unclamped — negative means a deposit is required to fund the changes */
  projectedCash: number
}

export interface UseRebalanceExecutionParams {
  executionId?: string
  planId?: string
  portfolioIds: string[]
  filterByModel?: boolean
  /** Create an AD_HOC execution (seeded from live holdings, no plan) — requires `currency` */
  adhoc?: boolean
  /** Portfolio report currency — required when `adhoc` is true */
  currency?: string
}

export interface UseRebalanceExecutionResult {
  execution: ExecutionDto | null
  displayItems: DisplayItem[]
  activeItems: DisplayItem[]
  cashSummary: CashSummary
  /** Rows held or wanted that have no price, so they are in no total or weight */
  unpricedItems: DisplayItem[]
  /** True until each of them is priced or excluded. The server refuses to book it while true */
  incomplete: boolean
  brokers: BrokerWithAccounts[]
  selectedBrokerId: string | undefined
  setSelectedBrokerId: (id: string | undefined) => void
  states: {
    loading: boolean
    saving: boolean
    refreshing: boolean
    committing: boolean
    hasChanges: boolean
    error: string | null
  }
  handlers: {
    initialize: () => Promise<void>
    save: () => Promise<boolean>
    refresh: () => Promise<void>
    commit: () => Promise<
      | {
          portfolioId: string
          transactionStatus: TrnStatus
          warnings: string[]
        }
      | undefined
    >
    targetChange: (assetId: string, value: number) => void
    excludeToggle: (assetId: string) => void
    /**
     * Sets exclusion for every non-cash, non-locked row in one pass — backs
     * the select-all header checkbox. Locked (server-enforced, e.g. PRIVATE)
     * rows are never touched: the server ignores exclusion changes on them
     * anyway, so leaving their local state alone keeps the UI honest.
     */
    setIncludeAll: (included: boolean) => void
    setAllToCurrent: () => void
    setAllToTarget: () => void
    setAllToZero: () => void
    setAllToAdjusted: () => void
    setToCurrent: (assetId: string, currentWeight: number) => void
    setToTarget: (assetId: string) => void
    /** Resets a single row's target back to its seeded `originalTarget`. */
    resetTarget: (assetId: string) => void
    setError: (msg: string | null) => void
  }
  /** Set after a new execution is created so the page can update the URL */
  createdExecutionId: string | null
}

// --- Trade math (mirrors svc-rebalance's RebalanceEngine) ---
//
// The server books its own figures. These only keep the screen live while a
// target is being edited, so they must land on the same numbers.

/**
 * Rounds halves away from zero, as the server's decimals do. Works on the
 * decimal digits, because 1.005 * 100 is 100.49999999999999.
 */
function roundTo(value: number, decimals: number): number {
  // 15 digits is what a double holds exactly; the rest is noise from the sums.
  const digits = String(Number(Math.abs(value).toPrecision(15)))
  const [mantissa, exponent = "0"] = digits.split("e")
  const shifted = Number(`${mantissa}e${Number(exponent) + decimals}`)
  const rounded = Math.round(shifted)
  // `|| 0` turns -0 into 0
  return Math.sign(value) * Number(`${rounded}e-${decimals}`) || 0
}

const roundMoney = (amount: number): number => roundTo(amount, 2)

/** The precision the server stores a weight with. */
const roundWeight = (weight: number): number => roundTo(weight, 6)

/** Unit price in the execution's currency; 0 when not known. */
function unitPrice(item: ExecutionItemDto): number {
  if (item.snapshotPrice) return item.snapshotPrice
  return item.snapshotQuantity > 0
    ? item.snapshotValue / item.snapshotQuantity
    : 0
}

/** Mirrors the server's ExecutionItem.isUnpriced for the target on screen. */
function isUnpriced(item: ExecutionItemDto, target: number): boolean {
  return (
    !item.isCash &&
    unitPrice(item) <= 0 &&
    (item.snapshotQuantity !== 0 || target > 0)
  )
}

type Trade = Pick<ExecutionItemDto, "deltaQuantity" | "deltaValue">

const NO_TRADE: Trade = { deltaQuantity: 0, deltaValue: 0 }

/**
 * Whole units towards the target. A full exit sells the odd fraction too, and
 * no sale is of more than is held.
 */
function tradeToTarget(
  item: ExecutionItemDto,
  target: number,
  totalPortfolioValue: number,
): Trade {
  if (
    item.isPrivate === true ||
    isUnpriced(item, target) ||
    target === item.snapshotWeight
  )
    return NO_TRADE
  const wanted = totalPortfolioValue * target - item.snapshotValue
  if (item.isCash) {
    const cash = roundMoney(wanted)
    return { deltaQuantity: cash, deltaValue: cash }
  }
  const price = unitPrice(item)
  const wholeUnits = price > 0 ? roundTo(wanted / price, 0) : 0
  const held = Math.max(item.snapshotQuantity, 0)
  const sellAll = held > 0 && (target === 0 || -wholeUnits > held)
  const deltaQuantity = sellAll ? -held : wholeUnits
  return { deltaQuantity, deltaValue: roundMoney(deltaQuantity * price) }
}

/**
 * Return-adjusted targets share out the money in assets, so they make room for
 * the cash held before they are used as target weights.
 */
function adjustedOverrides(items: ExecutionItemDto[]): Record<string, number> {
  const cashWeight = items.find((item) => item.isCash)?.snapshotWeight ?? 0
  const overrides: Record<string, number> = {}
  items.forEach((item) => {
    if (!item.isCash && item.returnAdjustedTarget != null) {
      overrides[item.assetId] = roundWeight(
        item.returnAdjustedTarget * (1 - cashWeight),
      )
    }
  })
  return overrides
}

// --- Hook ---

export function useRebalanceExecution(
  params: UseRebalanceExecutionParams,
): UseRebalanceExecutionResult {
  const { executionId, planId, portfolioIds, filterByModel, adhoc, currency } =
    params

  // Core state
  const [execution, setExecution] = useState<ExecutionDto | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [committing, setCommitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hasChanges, setHasChanges] = useState(false)

  // Local state for pending changes (synced to server on save)
  const [localOverrides, setLocalOverrides] = useState<
    Record<string, number | undefined>
  >({})
  const [localExclusions, setLocalExclusions] = useState<
    Record<string, boolean>
  >({})

  // Baseline target weight per row, captured once when the execution is
  // loaded/created (and re-captured on refresh) — never mutated by edits.
  // Backs the per-row "reset to original" affordance and the Trade column's
  // delta-vs-original label.
  const [originalTargets, setOriginalTargets] = useState<
    Record<string, number>
  >({})

  // Asset ids that arrived excluded=true in the server payload the moment
  // the execution was loaded/created (re-captured on refresh, same cadence
  // as originalTargets). Backs the transitional isPrivate-undefined fallback
  // in setIncludeAll: against a backend that hasn't deployed `isPrivate` yet,
  // a row the server itself excluded at load (e.g. an un-flagged PRIVATE/CPF
  // asset) stays immune to the bulk select-all toggle rather than being
  // silently force-included.
  const [initialExcluded, setInitialExcluded] = useState<Set<string>>(new Set())

  // Broker selection (settlement account auto-defaults on backend)
  const [selectedBrokerId, setSelectedBrokerId] = useState<string | undefined>(
    undefined,
  )

  // For URL update after creation
  const [createdExecutionId, setCreatedExecutionId] = useState<string | null>(
    null,
  )

  // Guards the create-execution POST against firing twice for the same
  // mount/param-set. The mount effect's re-entry guard reads `execution` /
  // `loading` from render-time state, but two effect invocations that both
  // fire before either state update commits (React 18 dev double-invoke, or
  // any re-render racing the in-flight fetch) both see the pre-create
  // snapshot and both pass the guard — each issuing its own POST and
  // orphaning a duplicate DRAFT execution. A ref is synchronous and shared
  // across those invocations, so the second one bails out immediately.
  const createInFlightRef = useRef(false)

  // Local edit state as the server's items state it: a loaded execution, or a
  // refreshed one. Fresh creates seed differently (return-adjusted targets).
  const seedLocalState = useCallback((items: ExecutionItemDto[]): void => {
    const overrides: Record<string, number | undefined> = {}
    const exclusions: Record<string, boolean> = {}
    const original: Record<string, number> = {}
    items.forEach((item) => {
      if (item.hasOverride) {
        overrides[item.assetId] = item.effectiveTarget
      }
      if (item.excluded) {
        exclusions[item.assetId] = true
      }
      original[item.assetId] = item.effectiveTarget
    })
    setLocalOverrides(overrides)
    setLocalExclusions(exclusions)
    setOriginalTargets(original)
    setInitialExcluded(
      new Set(
        items.filter((item) => item.excluded).map((item) => item.assetId),
      ),
    )
  }, [])

  // --- SWR data ---

  const { data: brokersData } = useSwr(
    brokersWithAccountsKey,
    simpleFetcher(brokersWithAccountsKey),
  )
  const brokers: BrokerWithAccounts[] = useMemo(
    () => brokersData?.data || [],
    [brokersData],
  )

  // Account assets (incl. broker settlement lines) — same source
  // InvestCashDialog uses to resolve a broker's own cash line for commit
  // (see resolveBrokerCashAssetId below). `Asset` is structurally
  // compatible with that helper's expected shape (id/code/market.currency/
  // accountingType.currency/priceSymbol) — verified against types/beancounter's
  // Asset/Market/AccountingType/Currency, not just assumed.
  const { data: accountAssetsData } = useSwr(
    accountsKey,
    simpleFetcher(accountsKey),
  )
  const accountAssets = useMemo(
    () =>
      accountAssetsData?.data
        ? (Object.values(accountAssetsData.data) as Asset[])
        : [],
    [accountAssetsData],
  )

  // Convenience default: if the user has exactly one broker, pre-select it.
  // No reason to make them pick from a single-item list. We only set this
  // once (when brokers first resolve) — if the user has explicitly cleared
  // the selection back to "No account" we don't re-apply. Render-phase "store
  // previous value" pattern (mirrors the prior effect keyed on [brokers])
  // avoids a cascading effect.
  const [prevBrokers, setPrevBrokers] = useState(brokers)
  if (brokers !== prevBrokers) {
    setPrevBrokers(brokers)
    if (brokers.length === 1 && selectedBrokerId === undefined) {
      setSelectedBrokerId(brokers[0].id)
    }
  }

  // --- Operations ---

  const initializeExecution = useCallback(async () => {
    if (executionId) {
      // Load existing execution
      setLoading(true)
      setError(null)
      try {
        const response = await getExecution(executionId)
        if (!response.ok) {
          setError(`Failed to load execution: ${response.status}`)
          return
        }
        const data = await response.json()
        setExecution(data.data)
        seedLocalState(data.data.items)
      } catch (err) {
        console.error("Failed to load execution:", err)
        setError(toErrorMessage(err, "Failed to load execution"))
      } finally {
        setLoading(false)
      }
    } else {
      // Create new execution: model-based (planId) or ad-hoc (adhoc + currency).
      // Ad-hoc omits planId entirely — the server rejects AD_HOC requests that
      // supply one.
      const createBody = planId
        ? { planId, portfolioIds, filterByModel: filterByModel === true }
        : adhoc && currency
          ? { mode: "AD_HOC" as const, portfolioIds, currency }
          : null

      if (!createBody || portfolioIds.length === 0) return

      // Bail if a create is already in flight (or already succeeded) for
      // this hook instance — see createInFlightRef above.
      if (createInFlightRef.current) return
      createInFlightRef.current = true

      setLoading(true)
      setError(null)
      try {
        const response = await createExecution(createBody)
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}))
          setError(
            errorData.message ||
              `Failed to create execution: ${response.status}`,
          )
          // Allow a retry (e.g. via the error banner's Retry button) to
          // issue a fresh create.
          createInFlightRef.current = false
          return
        }
        const data = await response.json()
        setExecution(data.data)
        // Default to return-adjusted targets for new executions (ad-hoc
        // executions have no returnAdjustedTarget, so this is a no-op there —
        // items are already seeded with zero deltas).
        const adjusted = adjustedOverrides(data.data.items)
        const original: Record<string, number> = {}
        data.data.items.forEach((item: ExecutionItemDto) => {
          // Original = whatever the row is actually seeded with (the
          // return-adjusted target when applied, else the server's own
          // effectiveTarget — e.g. cash, or ad-hoc items with none).
          original[item.assetId] =
            adjusted[item.assetId] ?? item.effectiveTarget
        })
        setLocalOverrides(adjusted)
        // The server does not have these targets yet, and it books its own.
        if (Object.keys(adjusted).length > 0) setHasChanges(true)
        setOriginalTargets(original)
        setInitialExcluded(
          new Set(
            data.data.items
              .filter((item: ExecutionItemDto) => item.excluded)
              .map((item: ExecutionItemDto) => item.assetId),
          ),
        )
        // Signal that the page should update the URL
        setCreatedExecutionId(data.data.id)
      } catch (err) {
        console.error("Failed to create execution:", err)
        setError(toErrorMessage(err, "Failed to create execution"))
        createInFlightRef.current = false
      } finally {
        setLoading(false)
      }
    }
  }, [
    executionId,
    planId,
    portfolioIds,
    filterByModel,
    adhoc,
    currency,
    seedLocalState,
  ])

  // Initialize on mount (skip if already loaded, loading, or errored)
  useEffect(() => {
    if (
      !execution &&
      !loading &&
      !error &&
      (executionId ||
        (planId && portfolioIds.length > 0) ||
        (adhoc && currency && portfolioIds.length > 0))
    ) {
      // Genuine async data-load orchestration: fetches/creates an execution
      // and sets state from the awaited result. Guarded against re-entry by
      // the execution/loading/error checks above. Not derivable in render.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      initializeExecution()
    }
  }, [
    execution,
    loading,
    error,
    executionId,
    planId,
    portfolioIds.length,
    adhoc,
    currency,
    initializeExecution,
  ])

  // Save execution changes
  const handleSave = useCallback(async (): Promise<boolean> => {
    if (!execution) return false

    setSaving(true)
    try {
      // PRIVATE rows are omitted entirely: the server ignores exclusion
      // changes on them anyway (it never un-excludes a non-tradeable asset),
      // so sending them is pure noise — and it keeps the payload honest
      // about what this save can actually affect.
      const itemUpdates: ExecutionItemUpdate[] = execution.items
        .filter((item) => item.isPrivate !== true)
        .map((item) => ({
          assetId: item.assetId,
          effectiveTargetOverride: localOverrides[item.assetId],
          clearTargetOverride: localOverrides[item.assetId] === undefined,
          excluded: localExclusions[item.assetId] ?? item.excluded,
        }))

      const response = await updateExecution(execution.id, {
        itemUpdates,
      })

      if (!response.ok) {
        setError(`Failed to save: ${response.status}`)
        return false
      }

      const data = await response.json()
      setExecution(data.data)
      setHasChanges(false)
      return true
    } catch (err) {
      console.error("Failed to save execution:", err)
      setError(toErrorMessage(err, "Failed to save"))
      return false
    } finally {
      setSaving(false)
    }
  }, [execution, localOverrides, localExclusions])

  // Refresh holdings
  const handleRefresh = useCallback(async () => {
    if (!execution) return

    // Save any pending changes first
    if (hasChanges) {
      await handleSave()
    }

    setRefreshing(true)
    try {
      const response = await refreshExecution(execution.id)

      if (!response.ok) {
        setError(`Failed to refresh: ${response.status}`)
        return
      }

      const data = await response.json()
      setExecution(data.data)
      seedLocalState(data.data.items)
      setHasChanges(false)
    } catch (err) {
      console.error("Failed to refresh:", err)
      setError(toErrorMessage(err, "Failed to refresh"))
    } finally {
      setRefreshing(false)
    }
  }, [execution, hasChanges, handleSave, seedLocalState])

  // --- Target change handlers ---

  const handleTargetChange = useCallback(
    (assetId: string, value: number): void => {
      setLocalOverrides((prev) => ({ ...prev, [assetId]: value }))
      setHasChanges(true)
    },
    [],
  )

  const handleExcludeToggle = useCallback(
    (assetId: string): void => {
      // Belt-and-braces: the per-row checkbox is disabled for isPrivate rows
      // at the UI layer, but guard here too in case a caller wires the
      // handler directly — a PRIVATE row must never be force-included.
      const item = execution?.items.find((i) => i.assetId === assetId)
      if (item?.isPrivate === true) return
      setLocalExclusions((prev) => ({ ...prev, [assetId]: !prev[assetId] }))
      setHasChanges(true)
    },
    [execution],
  )

  const handleSetIncludeAll = useCallback(
    (included: boolean): void => {
      if (!execution) return
      setLocalExclusions((prev) => {
        const next = { ...prev }
        execution.items.forEach((item) => {
          // Cash isn't a toggleable row; locked (server-enforced) rows are
          // never touched by the bulk action — the server ignores exclusion
          // changes on them, so leaving local state alone keeps the select-all
          // checkbox's semantics honest about what it actually affects.
          if (item.isCash || item.locked) return
          // PRIVATE rows are never toggled by the bulk action, in either
          // direction — same rationale as `locked` above, but keyed on the
          // explicit isPrivate flag. Transitionally (old backend, isPrivate
          // undefined on every item), a row that arrived excluded=true at
          // load is treated the same way, since it's very likely an
          // un-flagged PRIVATE/CPF asset the server itself already excluded.
          const immune =
            item.isPrivate === true ||
            (item.isPrivate === undefined && initialExcluded.has(item.assetId))
          if (immune) return
          next[item.assetId] = !included
        })
        return next
      })
      setHasChanges(true)
    },
    [execution, initialExcluded],
  )

  const handleResetTarget = useCallback(
    (assetId: string): void => {
      const original = originalTargets[assetId]
      if (original === undefined) return
      setLocalOverrides((prev) => ({ ...prev, [assetId]: original }))
      setHasChanges(true)
    },
    [originalTargets],
  )

  const handleSetAllToCurrent = useCallback((): void => {
    if (!execution) return
    const overrides: Record<string, number> = {}
    execution.items.forEach((item) => {
      if (!item.isCash) {
        overrides[item.assetId] = item.snapshotWeight
      }
    })
    setLocalOverrides(overrides)
    setHasChanges(true)
  }, [execution])

  const handleSetAllToTarget = useCallback((): void => {
    setLocalOverrides({})
    setLocalExclusions({})
    setHasChanges(true)
  }, [])

  const handleSetAllToZero = useCallback((): void => {
    if (!execution) return
    const overrides: Record<string, number> = {}
    execution.items.forEach((item) => {
      if (item.isCash) {
        overrides[item.assetId] = 1 // Cash becomes 100%
      } else {
        overrides[item.assetId] = 0
      }
    })
    setLocalOverrides(overrides)
    setLocalExclusions({})
    setHasChanges(true)
  }, [execution])

  const handleSetAllToAdjusted = useCallback((): void => {
    if (!execution) return
    setLocalOverrides(adjustedOverrides(execution.items))
    setHasChanges(true)
  }, [execution])

  const handleSetToCurrent = useCallback(
    (assetId: string, currentWeight: number): void => {
      setLocalOverrides((prev) => ({ ...prev, [assetId]: currentWeight }))
      setHasChanges(true)
    },
    [],
  )

  const handleSetToTarget = useCallback((assetId: string): void => {
    setLocalOverrides((prev) => {
      const newOverrides = { ...prev }
      delete newOverrides[assetId]
      return newOverrides
    })
    setLocalExclusions((prev) => {
      const newExcluded = { ...prev }
      delete newExcluded[assetId]
      return newExcluded
    })
    setHasChanges(true)
  }, [])

  // Commit execution - create transactions. Routes settlement into the
  // selected broker's own cash line (e.g. IBRK-USD) when resolvable —
  // mirrors InvestCashDialog's resolution exactly (same brokers +
  // accountAssets sources, see resolveBrokerCashAssetId) — otherwise omits
  // cashAssetId so the backend falls back to the generic CASH/{currency}
  // asset for the execution's currency.
  const handleCommit = useCallback(async (): Promise<
    | { portfolioId: string; transactionStatus: TrnStatus; warnings: string[] }
    | undefined
  > => {
    if (!execution || execution.portfolioIds.length === 0) return undefined

    setCommitting(true)
    setError(null)

    try {
      const portfolioId = execution.portfolioIds[0]
      const transactionStatus: TrnStatus = TRN_STATUS.PROPOSED
      const cashAssetId =
        resolveBrokerCashAssetId({
          brokerId: selectedBrokerId,
          currency: execution.currency,
          brokers,
          accountAssets,
        }) ?? undefined

      const commitRequest: CommitExecutionRequest = {
        portfolioId,
        transactionStatus,
        brokerId: selectedBrokerId,
        cashAssetId,
      }

      const response = await commitExecution(execution.id, commitRequest)

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        setError(
          errorData.message || `Failed to commit execution: ${response.status}`,
        )
        return undefined
      }

      return {
        portfolioId,
        transactionStatus,
        warnings: await parseWarnings(response),
      }
    } catch (err) {
      console.error("Failed to commit execution:", err)
      setError(toErrorMessage(err, "Failed to commit"))
      return undefined
    } finally {
      setCommitting(false)
    }
  }, [execution, selectedBrokerId, brokers, accountAssets])

  // --- Computed values ---

  // Single source of truth for target-weight rescaling, projected (post-trade)
  // values/weights, and cash-impact figures. One pass over `execution.items`
  // feeds both `displayItems` (incl. the After-% column) and `cashSummary` so
  // the two never drift out of sync with independent calculations.
  const computed = useMemo(() => {
    if (!execution) {
      return {
        items: [] as DisplayItem[],
        targetCash: 0,
        cashFromSales: 0,
        cashForPurchases: 0,
        netImpact: 0,
        projectedCash: 0,
      }
    }

    const totalPortfolioValue = execution.totalPortfolioValue

    // Find the cash item - cash stays at current weight by default (not scaled)
    const cashItem = execution.items.find((item) => item.isCash)
    const cashEffectiveTarget = cashItem
      ? (localOverrides[cashItem.assetId] ?? cashItem.snapshotWeight)
      : 0

    // Calculate available allocation for non-cash assets (1 - cash target)
    const availableForAssets = 1 - cashEffectiveTarget

    // Sum of PLAN target weights for all non-cash assets (for proportional
    // scaling). A PRIVATE asset is outside the portfolio being balanced.
    const totalPlanTargetWeights = execution.items
      .filter((item) => !item.isCash && item.isPrivate !== true)
      .reduce((sum, item) => sum + item.planTargetWeight, 0)

    // Without a plan the targets are the current weights, which already leave
    // room for the cash held.
    const scaled =
      execution.planId !== null ||
      (cashItem !== undefined && localOverrides[cashItem.assetId] !== undefined)

    const calculatedTarget = (item: ExecutionItemDto): number => {
      if (item.isCash) return item.snapshotWeight
      // INVEST_CASH shares out one sum of money. The server fixes the shares.
      if (execution.mode === "INVEST_CASH") return item.effectiveTarget
      if (!scaled) return item.planTargetWeight
      return totalPlanTargetWeights > 0
        ? roundWeight(
            (item.planTargetWeight / totalPlanTargetWeights) *
              availableForAssets,
          )
        : 0
    }

    const tradeFor = (item: ExecutionItemDto, target: number): Trade => {
      if (execution.status !== "DRAFT") return item
      if (execution.mode === "INVEST_CASH") {
        if (item.isCash || target === item.effectiveTarget) return item
        return tradeToTarget(
          { ...item, snapshotWeight: 0, snapshotValue: 0, snapshotQuantity: 0 },
          target,
          execution.investmentAmount ?? 0,
        )
      }
      return tradeToTarget(item, target, totalPortfolioValue)
    }

    const base = execution.items.map((item) => {
      const isCash = item.isCash ?? false
      // PRIVATE rows are always excluded, regardless of local state — belt
      // for the case local state briefly diverges (e.g. a stray toggle
      // slips past the disabled UI before a re-render lands).
      const isExcluded =
        item.isPrivate === true
          ? true
          : (localExclusions[item.assetId] ?? item.excluded)
      const isImmune =
        item.isPrivate === true ||
        (item.isPrivate === undefined && initialExcluded.has(item.assetId))

      const effectiveTarget =
        item.isPrivate === true
          ? 0
          : (localOverrides[item.assetId] ?? calculatedTarget(item))
      const trade = tradeFor(item, effectiveTarget)
      // The server books nothing at or below the threshold, so show nothing.
      const { deltaQuantity, deltaValue } =
        isCash || Math.abs(trade.deltaValue) > (execution.actionThreshold ?? 0)
          ? trade
          : NO_TRADE

      return {
        ...item,
        unpriced: isUnpriced(item, effectiveTarget),
        effectiveTarget,
        deltaValue,
        deltaQuantity,
        isExcluded,
        isCash,
        isImmune,
        // Fallback covers the render that lands between `setExecution` and
        // the paired `setOriginalTargets` call (both fire from the same
        // async handler, but state updates aren't batched across `await`
        // boundaries in every React version) — the server's own
        // `effectiveTarget` is the right seed value regardless.
        originalTarget: originalTargets[item.assetId] ?? item.effectiveTarget,
      }
    })

    // Cash impact of the trades: sales generate cash, purchases consume it,
    // and any explicit cash-target change releases/absorbs the difference.
    // Excluded rows (incl. server-auto-excluded PRIVATE/CPF assets) never
    // reach the market, so they're skipped here.
    const currentCash = execution.snapshotCashValue
    const cashDisplay = base.find((item) => item.isCash)
    const targetCash = roundMoney(currentCash + (cashDisplay?.deltaValue ?? 0))

    let cashFromSales = 0
    let cashForPurchases = 0
    for (const item of base) {
      if (item.isCash || item.isExcluded) continue
      if (item.deltaValue < 0) {
        cashFromSales += Math.abs(item.deltaValue)
      } else if (item.deltaValue > 0) {
        cashForPurchases += item.deltaValue
      }
    }
    cashFromSales = roundMoney(cashFromSales)
    cashForPurchases = roundMoney(cashForPurchases)
    const projectedCash = roundMoney(
      currentCash + cashFromSales - cashForPurchases,
    )
    const netImpact = roundMoney(projectedCash - targetCash)
    // Negative projected cash means the rebalance needs a deposit — it's not
    // a negative asset, so the After-% denominator clamps it to zero (the
    // deposit itself is exactly what dilutes the other rows' weights).
    const projectedCashClamped = Math.max(projectedCash, 0)

    const projectedNonCashTotal = base
      .filter((item) => !item.isCash && !item.isExcluded)
      .reduce((sum, item) => sum + (item.snapshotValue + item.deltaValue), 0)
    const projectedTotal = projectedNonCashTotal + projectedCashClamped

    const items: DisplayItem[] = base.map((item) => {
      if (item.isCash) {
        return {
          ...item,
          projectedValue: projectedCashClamped,
          projectedWeight:
            projectedTotal > 0 ? projectedCashClamped / projectedTotal : 0,
        }
      }
      const projectedValue = item.snapshotValue + item.deltaValue
      return {
        ...item,
        projectedValue,
        projectedWeight: item.isExcluded
          ? null
          : projectedTotal > 0
            ? projectedValue / projectedTotal
            : 0,
      }
    })

    return {
      items,
      targetCash,
      cashFromSales,
      cashForPurchases,
      netImpact,
      projectedCash,
    }
  }, [
    execution,
    localOverrides,
    localExclusions,
    originalTargets,
    initialExcluded,
  ])

  const displayItems = computed.items

  const activeItems = useMemo(
    () =>
      displayItems.filter(
        (item) => !item.isExcluded && !item.isCash && item.deltaQuantity !== 0,
      ),
    [displayItems],
  )

  const unpricedItems = displayItems.filter(
    (item) => item.unpriced && item.isPrivate !== true,
  )

  const cashSummary: CashSummary = useMemo(
    () => ({
      currentMarketValue: execution?.totalPortfolioValue ?? 0,
      currentCash: execution?.snapshotCashValue ?? 0,
      targetCash: computed.targetCash,
      cashFromSales: computed.cashFromSales,
      cashForPurchases: computed.cashForPurchases,
      netImpact: computed.netImpact,
      projectedCash: computed.projectedCash,
    }),
    [execution, computed],
  )

  return {
    execution,
    displayItems,
    activeItems,
    cashSummary,
    unpricedItems,
    incomplete: unpricedItems.some((item) => !item.isExcluded),
    brokers,
    selectedBrokerId,
    setSelectedBrokerId,
    states: {
      loading,
      saving,
      refreshing,
      committing,
      hasChanges,
      error,
    },
    handlers: {
      initialize: initializeExecution,
      save: handleSave,
      refresh: handleRefresh,
      commit: handleCommit,
      targetChange: handleTargetChange,
      excludeToggle: handleExcludeToggle,
      setIncludeAll: handleSetIncludeAll,
      setAllToCurrent: handleSetAllToCurrent,
      setAllToTarget: handleSetAllToTarget,
      setAllToZero: handleSetAllToZero,
      setAllToAdjusted: handleSetAllToAdjusted,
      setToCurrent: handleSetToCurrent,
      setToTarget: handleSetToTarget,
      resetTarget: handleResetTarget,
      setError,
    },
    createdExecutionId,
  }
}
