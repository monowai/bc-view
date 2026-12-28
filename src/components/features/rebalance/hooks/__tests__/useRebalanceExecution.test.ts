import { renderHook, act } from "@testing-library/react"
import { DisplayItem, useRebalanceExecution } from "../useRebalanceExecution"
import useSwr from "swr"
import { ExecutionDto, ExecutionItemDto } from "types/rebalance"

jest.mock("swr")
const mockUseSwr = useSwr as jest.MockedFunction<typeof useSwr>

// --- Fixtures ---

const makeItem = (
  overrides: Partial<ExecutionItemDto> = {},
): ExecutionItemDto => ({
  id: overrides.id ?? "item-1",
  assetId: overrides.assetId ?? "asset-1",
  assetCode: overrides.assetCode ?? "AAPL",
  assetName: overrides.assetName ?? "Apple Inc",
  snapshotWeight: overrides.snapshotWeight ?? 0.5,
  snapshotValue: overrides.snapshotValue ?? 5000,
  snapshotQuantity:
    overrides.snapshotQuantity ??
    (overrides.snapshotValue ?? 5000) / (overrides.snapshotPrice || 100),
  snapshotPrice: overrides.snapshotPrice ?? 100,
  priceCurrency: overrides.priceCurrency ?? "USD",
  planTargetWeight: overrides.planTargetWeight ?? 0.6,
  returnAdjustedTarget: overrides.returnAdjustedTarget ?? 0.58,
  effectiveTarget: overrides.effectiveTarget ?? 0.6,
  hasOverride: overrides.hasOverride ?? false,
  deltaValue: overrides.deltaValue ?? 1000,
  deltaQuantity: overrides.deltaQuantity ?? 10,
  action: overrides.action ?? "BUY",
  excluded: overrides.excluded ?? false,
  locked: overrides.locked ?? false,
  sortOrder: overrides.sortOrder ?? 0,
  isCash: overrides.isCash ?? false,
  rationale: overrides.rationale ?? undefined,
  isPrivate: overrides.isPrivate,
})

const makeCashItem = (
  overrides: Partial<ExecutionItemDto> = {},
): ExecutionItemDto =>
  makeItem({
    id: "cash-item",
    assetId: "cash-usd",
    assetCode: "USD",
    assetName: "US Dollar",
    snapshotWeight: 0.1,
    snapshotValue: 1000,
    snapshotQuantity: 1000,
    snapshotPrice: 1,
    planTargetWeight: 0.1,
    returnAdjustedTarget: undefined,
    effectiveTarget: 0.1,
    isCash: true,
    action: "HOLD",
    deltaValue: 0,
    deltaQuantity: 0,
    ...overrides,
  })

const makeExecution = (
  overrides: Partial<ExecutionDto> = {},
): ExecutionDto => ({
  id: overrides.id ?? "exec-1",
  // Nullable AD_HOC fields: use `in` rather than `??` so an explicit `null`
  // override (ad-hoc fixtures) isn't collapsed back to the default — `??`
  // treats null and undefined alike.
  planId: "planId" in overrides ? overrides.planId! : "plan-1",
  planVersion: "planVersion" in overrides ? overrides.planVersion! : 1,
  modelId: "modelId" in overrides ? overrides.modelId! : "model-1",
  modelName: "modelName" in overrides ? overrides.modelName! : "Test Model",
  portfolioIds: overrides.portfolioIds ?? ["portfolio-1"],
  snapshotTotalValue: overrides.snapshotTotalValue ?? 10000,
  snapshotCashValue: overrides.snapshotCashValue ?? 1000,
  totalPortfolioValue: overrides.totalPortfolioValue ?? 10000,
  actionThreshold: overrides.actionThreshold ?? 10,
  currency: overrides.currency ?? "USD",
  status: overrides.status ?? "DRAFT",
  actions: overrides.actions,
  mode: overrides.mode ?? "REBALANCE",
  items: overrides.items ?? [
    makeItem(),
    makeItem({
      id: "item-2",
      assetId: "asset-2",
      assetCode: "MSFT",
      assetName: "Microsoft",
      snapshotWeight: 0.4,
      snapshotValue: 4000,
      planTargetWeight: 0.3,
      returnAdjustedTarget: 0.32,
    }),
    makeCashItem(),
  ],
  cashSummary: overrides.cashSummary ?? {
    currency: overrides.currency ?? "USD",
    targetCash: 1000,
    currentCash: 1000,
    cashFromSales: 0,
    cashForPurchases: 0,
    netImpact: 0,
    projectedCash: 1000,
    projectedMarketValue: 10000,
  },
  createdAt: overrides.createdAt ?? "2025-01-01",
  updatedAt: overrides.updatedAt ?? "2025-01-01",
})

/** Nothing loaded: no brokers and no portfolio */
function setupSwrMocks(): void {
  mockUseSwr.mockReturnValue({ data: undefined } as ReturnType<typeof useSwr>)
}

/** Mock fetch to return an execution, with optional extra responses queued after */
function mockFetchWithExecution(
  exec: ExecutionDto,
  ...extraResponses: Array<{ ok: boolean; status?: number; data?: unknown }>
): void {
  const mock = global.fetch as jest.Mock
  // First call loads the execution
  mock.mockResolvedValueOnce({
    ok: true,
    json: () => Promise.resolve({ data: exec }),
  })
  // Queue extra responses for save/refresh/commit
  for (const resp of extraResponses) {
    mock.mockResolvedValueOnce({
      ok: resp.ok,
      status: resp.status ?? (resp.ok ? 200 : 500),
      json: () => Promise.resolve(resp.data ?? {}),
    })
  }
}

/** Render the hook with an executionId and wait for initialization to complete */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
async function renderWithExecution(
  exec: ExecutionDto,
  paramOverrides: Record<string, unknown> = {},
  ...extraFetchResponses: Array<{
    ok: boolean
    status?: number
    data?: unknown
  }>
) {
  mockFetchWithExecution(exec, ...extraFetchResponses)

  const params = {
    executionId: exec.id,
    portfolioIds: exec.portfolioIds,
    ...paramOverrides,
  }

  const hook = renderHook(() => useRebalanceExecution(params))

  // Wait for useEffect init to complete
  await act(async () => {})

  return hook
}

describe("useRebalanceExecution", () => {
  beforeEach(() => {
    mockUseSwr.mockReset()
    global.fetch = jest.fn()
    setupSwrMocks()
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  // --- Initial state ---

  it("returns initial empty state when no params provided", () => {
    const { result } = renderHook(() =>
      useRebalanceExecution({ portfolioIds: [] }),
    )

    expect(result.current.execution).toBeNull()
    expect(result.current.displayItems).toEqual([])
    expect(result.current.activeItems).toEqual([])
    expect(result.current.states.loading).toBe(false)
    expect(result.current.states.error).toBeNull()
    expect(result.current.createdExecutionId).toBeNull()
  })

  // --- Load existing execution ---

  it("loads existing execution by executionId", async () => {
    const exec = makeExecution()
    const { result } = await renderWithExecution(exec)

    expect(global.fetch).toHaveBeenCalledWith(
      "/api/rebalance/executions/exec-1",
    )
    expect(result.current.execution).toEqual(exec)
    expect(result.current.states.loading).toBe(false)
  })

  it("sets error on failed load", async () => {
    ;(global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      status: 404,
    })

    const { result } = renderHook(() =>
      useRebalanceExecution({
        executionId: "exec-1",
        portfolioIds: ["portfolio-1"],
      }),
    )

    await act(async () => {})

    expect(result.current.states.error).toBe("Failed to load execution: 404")
    expect(result.current.execution).toBeNull()
  })

  // --- Create new execution ---

  it("creates new execution when planId provided without executionId", async () => {
    const exec = makeExecution({ id: "new-exec-1" })
    ;(global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ data: exec }),
    })

    const { result } = renderHook(() =>
      useRebalanceExecution({
        planId: "plan-1",
        portfolioIds: ["portfolio-1"],
        filterByModel: true,
      }),
    )

    await act(async () => {})

    expect(global.fetch).toHaveBeenCalledWith("/api/rebalance/executions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        planId: "plan-1",
        portfolioIds: ["portfolio-1"],
        filterByModel: true,
      }),
    })
    expect(result.current.execution).toEqual(exec)
    expect(result.current.createdExecutionId).toBe("new-exec-1")
  })

  it("creates ad-hoc execution when adhoc+currency provided without planId", async () => {
    const exec = makeExecution({
      id: "adhoc-exec-1",
      planId: null,
      planVersion: null,
      modelId: null,
      modelName: null,
    })
    ;(global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ data: exec }),
    })

    const { result } = renderHook(() =>
      useRebalanceExecution({
        portfolioIds: ["portfolio-1"],
        adhoc: true,
        currency: "USD",
      }),
    )

    await act(async () => {})

    expect(global.fetch).toHaveBeenCalledWith("/api/rebalance/executions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "AD_HOC",
        portfolioIds: ["portfolio-1"],
        currency: "USD",
      }),
    })
    expect(result.current.execution).toEqual(exec)
    expect(result.current.createdExecutionId).toBe("adhoc-exec-1")
  })

  it("guards against a duplicate create POST when the mount effect fires twice before the first create resolves (React 18 dev double-invoke)", async () => {
    const exec = makeExecution({ id: "new-exec-1" })
    // Never resolves within this test — we only care how many creates were
    // dispatched before the (guarded) second attempt bails out.
    let resolveFetch: (value: unknown) => void = () => {}
    ;(global.fetch as jest.Mock).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve
        }),
    )

    const { result } = renderHook(() =>
      useRebalanceExecution({
        planId: "plan-1",
        portfolioIds: ["portfolio-1"],
        filterByModel: true,
      }),
    )

    // The mount effect has already fired initializeExecution() once (fetch
    // #1 is in flight, paused before its `await` resolves). Simulate a
    // second invocation of the same effect body — exactly what React 18
    // StrictMode's dev double-invoke (or a re-render racing the in-flight
    // create) does — before any state from the first call has committed.
    act(() => {
      result.current.handlers.initialize()
    })

    const createCalls = (global.fetch as jest.Mock).mock.calls.filter(
      ([url, opts]) =>
        url === "/api/rebalance/executions" && opts?.method === "POST",
    )
    expect(createCalls.length).toBe(1)

    // Let the in-flight create resolve so the test doesn't leak a pending
    // promise/timer into the next test.
    await act(async () => {
      resolveFetch({ ok: true, json: () => Promise.resolve({ data: exec }) })
      await Promise.resolve()
    })
  })

  it("does not create an execution when adhoc is true but currency is missing", async () => {
    const { result } = renderHook(() =>
      useRebalanceExecution({
        portfolioIds: ["portfolio-1"],
        adhoc: true,
      }),
    )

    await act(async () => {})

    expect(global.fetch).not.toHaveBeenCalledWith(
      "/api/rebalance/executions",
      expect.anything(),
    )
    expect(result.current.execution).toBeNull()
  })

  // --- Display items computation ---

  it("computes displayItems with effective targets", async () => {
    const exec = makeExecution({
      totalPortfolioValue: 10000,
      items: [
        makeItem({
          assetId: "a1",
          snapshotWeight: 0.5,
          snapshotValue: 5000,
          planTargetWeight: 0.6,
          snapshotPrice: 100,
          isCash: false,
        }),
        makeCashItem({
          assetId: "cash",
          snapshotWeight: 0.1,
          snapshotValue: 1000,
        }),
      ],
    })

    const { result } = await renderWithExecution(exec)

    expect(result.current.displayItems.length).toBe(2)

    // Cash item uses snapshotWeight as default
    const cashDisplay = result.current.displayItems.find((i) => i.isCash)
    expect(cashDisplay?.effectiveTarget).toBe(0.1)
  })

  it("filters activeItems to non-excluded, non-cash with significant delta", async () => {
    const exec = makeExecution({
      totalPortfolioValue: 10000,
      items: [
        makeItem({
          assetId: "buy-asset",
          snapshotWeight: 0.3,
          snapshotValue: 3000,
          planTargetWeight: 0.5,
          snapshotPrice: 100,
        }),
        makeItem({
          assetId: "hold-asset",
          snapshotWeight: 0.5,
          snapshotValue: 5000,
          planTargetWeight: 0.5,
          snapshotPrice: 100,
        }),
        makeCashItem({
          assetId: "cash",
          snapshotWeight: 0.2,
          snapshotValue: 2000,
        }),
      ],
    })

    const { result } = await renderWithExecution(exec)

    for (const item of result.current.activeItems) {
      expect(item.isCash).toBe(false)
      expect(item.isExcluded).toBe(false)
      expect(Math.abs(item.deltaValue)).toBeGreaterThan(100)
    }
  })

  // --- Target change handlers ---

  it("handleTargetChange updates local overrides and marks changes", async () => {
    const exec = makeExecution()
    const { result } = await renderWithExecution(exec)

    act(() => {
      result.current.handlers.targetChange("asset-1", 0.75)
    })

    expect(result.current.states.hasChanges).toBe(true)
    const item = result.current.displayItems.find(
      (i) => i.assetId === "asset-1",
    )
    expect(item?.effectiveTarget).toBe(0.75)
  })

  it("handleExcludeToggle toggles exclusion", async () => {
    const exec = makeExecution()
    const { result } = await renderWithExecution(exec)

    act(() => {
      result.current.handlers.excludeToggle("asset-1")
    })

    const item = result.current.displayItems.find(
      (i) => i.assetId === "asset-1",
    )
    expect(item?.isExcluded).toBe(true)
    expect(result.current.states.hasChanges).toBe(true)
  })

  it("handleSetAllToTarget clears overrides and exclusions", async () => {
    const exec = makeExecution()
    const { result } = await renderWithExecution(exec)

    // Set some overrides first
    act(() => {
      result.current.handlers.targetChange("asset-1", 0.9)
      result.current.handlers.excludeToggle("asset-2")
    })

    // Then reset all to target
    act(() => {
      result.current.handlers.setAllToTarget()
    })

    const item1 = result.current.displayItems.find(
      (i) => i.assetId === "asset-1",
    )
    const item2 = result.current.displayItems.find(
      (i) => i.assetId === "asset-2",
    )
    expect(item1?.isExcluded).toBe(false)
    expect(item2?.isExcluded).toBe(false)
  })

  it("handleSetAllToCurrent sets non-cash items to snapshot weights", async () => {
    const exec = makeExecution()
    const { result } = await renderWithExecution(exec)

    act(() => {
      result.current.handlers.setAllToCurrent()
    })

    for (const item of result.current.displayItems) {
      if (!item.isCash) {
        expect(item.effectiveTarget).toBe(item.snapshotWeight)
      }
    }
  })

  it("handleSetAllToZero sets non-cash to 0 and cash to 1", async () => {
    const exec = makeExecution()
    const { result } = await renderWithExecution(exec)

    act(() => {
      result.current.handlers.setAllToZero()
    })

    for (const item of result.current.displayItems) {
      if (item.isCash) {
        expect(item.effectiveTarget).toBe(1)
      } else {
        expect(item.effectiveTarget).toBe(0)
      }
    }
  })

  it("handleSetAllToAdjusted uses returnAdjustedTarget", async () => {
    const exec = makeExecution({
      items: [
        makeItem({
          assetId: "a1",
          returnAdjustedTarget: 0.55,
          planTargetWeight: 0.6,
          snapshotWeight: 0.5,
          snapshotValue: 5000,
        }),
        makeCashItem({ assetId: "cash" }),
      ],
      totalPortfolioValue: 10000,
    })

    const { result } = await renderWithExecution(exec)

    act(() => {
      result.current.handlers.setAllToAdjusted()
    })

    const item = result.current.displayItems.find((i) => i.assetId === "a1")
    // 55% of the 90% that is not cash. Weights sum to 1 with cash included
    // (svc-rebalance REQUIREMENTS.md), so 55% + 10% cash would leave a gap.
    expect(item?.effectiveTarget).toBe(0.495)
  })

  it("handleSetToCurrent copies snapshot weight for single item", async () => {
    const exec = makeExecution()
    const { result } = await renderWithExecution(exec)

    act(() => {
      result.current.handlers.setToCurrent("asset-1", 0.42)
    })

    const item = result.current.displayItems.find(
      (i) => i.assetId === "asset-1",
    )
    expect(item?.effectiveTarget).toBe(0.42)
  })

  it("handleSetToTarget removes override for single item", async () => {
    const exec = makeExecution()
    const { result } = await renderWithExecution(exec)

    // Set an override first
    act(() => {
      result.current.handlers.targetChange("asset-1", 0.99)
    })

    expect(
      result.current.displayItems.find((i) => i.assetId === "asset-1")
        ?.effectiveTarget,
    ).toBe(0.99)

    // Remove override
    act(() => {
      result.current.handlers.setToTarget("asset-1")
    })

    const item = result.current.displayItems.find(
      (i) => i.assetId === "asset-1",
    )
    expect(item?.effectiveTarget).not.toBe(0.99)
  })

  // --- Save ---

  it("handleSave sends PUT with item updates", async () => {
    const exec = makeExecution()
    const { result } = await renderWithExecution(
      exec,
      {},
      {
        ok: true,
        data: { data: exec },
      },
    )

    act(() => {
      result.current.handlers.targetChange("asset-1", 0.7)
    })

    await act(async () => {
      await result.current.handlers.save()
    })

    expect(global.fetch).toHaveBeenCalledWith(
      "/api/rebalance/executions/exec-1",
      expect.objectContaining({
        method: "PUT",
        headers: { "Content-Type": "application/json" },
      }),
    )
    expect(result.current.states.hasChanges).toBe(false)
  })

  it("handleSave preserves server-seeded excluded items the user never toggled", async () => {
    // Regression (E2E-confirmed, critical): on execution CREATE (ad-hoc or
    // model-based), the hook seeds localOverrides from the response but
    // never seeds localExclusions (unlike the load-existing-execution path,
    // which does). So a2 arrives excluded=true from the server (e.g. the
    // backend auto-excludes a PRIVATE/CPF asset) but localExclusions has no
    // entry for it. If handleSave falls back to `?? false` instead of `??
    // item.excluded`, it clobbers the server-seeded exclusion, and the
    // backend then recalculates and proposes a sell-to-zero for it.
    const exec = makeExecution({
      id: "adhoc-exec-1",
      planId: null,
      planVersion: null,
      modelId: null,
      modelName: null,
      items: [
        makeItem({ assetId: "a1", excluded: false }),
        makeItem({ assetId: "a2", excluded: true }),
        makeCashItem({ assetId: "cash" }),
      ],
    })
    ;(global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ data: exec }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ data: exec }),
      })

    const { result } = renderHook(() =>
      useRebalanceExecution({
        portfolioIds: ["portfolio-1"],
        adhoc: true,
        currency: "USD",
      }),
    )

    await act(async () => {})
    expect(result.current.execution).toEqual(exec)

    // The user never touches a2's checkbox — only an unrelated target
    // change on a1.
    act(() => {
      result.current.handlers.targetChange("a1", 0.7)
    })

    await act(async () => {
      await result.current.handlers.save()
    })

    const putCall = (global.fetch as jest.Mock).mock.calls.find(
      ([url, opts]) =>
        url === "/api/rebalance/executions/adhoc-exec-1" &&
        opts?.method === "PUT",
    )
    expect(putCall).toBeDefined()
    const body = JSON.parse(putCall![1].body)
    const a2Update = body.itemUpdates.find(
      (u: { assetId: string }) => u.assetId === "a2",
    )
    expect(a2Update.excluded).toBe(true)
  })

  // --- Refresh ---

  it("handleRefresh sends POST to refresh endpoint", async () => {
    const exec = makeExecution()
    const { result } = await renderWithExecution(
      exec,
      {},
      {
        ok: true,
        data: { data: exec },
      },
    )

    await act(async () => {
      await result.current.handlers.refresh()
    })

    expect(global.fetch).toHaveBeenCalledWith(
      "/api/rebalance/executions/exec-1/refresh",
      { method: "POST" },
    )
  })

  it("handleRefresh re-seeds local state from the refreshed execution", async () => {
    const exec = makeExecution()
    const refreshed = makeExecution({
      items: [
        makeItem({
          assetId: "asset-1",
          hasOverride: true,
          effectiveTarget: 0.7,
        }),
        makeItem({
          id: "item-2",
          assetId: "asset-2",
          excluded: true,
          effectiveTarget: 0.2,
        }),
      ],
    })
    const { result } = await renderWithExecution(
      exec,
      {},
      { ok: true, data: { data: refreshed } },
    )

    await act(async () => {
      await result.current.handlers.refresh()
    })

    expect(result.current.execution).toEqual(refreshed)
    const row = (assetId: string): DisplayItem =>
      result.current.displayItems.find(
        (i) => i.assetId === assetId,
      ) as DisplayItem
    expect(row("asset-1").effectiveTarget).toBe(0.7)
    expect(row("asset-1").originalTarget).toBe(0.7)
    expect(row("asset-2").isExcluded).toBe(true)
    expect(row("asset-2").originalTarget).toBe(0.2)
    expect(result.current.states.hasChanges).toBe(false)
  })

  // --- Commit ---

  it("handleCommit sends POST and returns portfolioId", async () => {
    const exec = makeExecution()
    const { result } = await renderWithExecution(
      exec,
      {},
      {
        ok: true,
        data: {
          data: {
            transactionsCreated: 3,
            transactionIds: ["t1", "t2", "t3"],
            warnings: ["Funding portfolio will be overdrawn"],
          },
        },
      },
    )

    let commitResult:
      | { portfolioId: string; transactionStatus: "PROPOSED" | "SETTLED" }
      | undefined
    await act(async () => {
      commitResult = await result.current.handlers.commit()
    })

    expect(commitResult).toEqual({
      portfolioId: "portfolio-1",
      transactionStatus: "PROPOSED",
      warnings: ["Funding portfolio will be overdrawn"],
    })
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/rebalance/executions/exec-1/commit",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
      }),
    )
  })

  it("handleCommit returns undefined on failure", async () => {
    const exec = makeExecution()
    const { result } = await renderWithExecution(
      exec,
      {},
      {
        ok: false,
        status: 500,
        data: { message: "Server error" },
      },
    )

    let commitResult: { portfolioId: string } | undefined
    await act(async () => {
      commitResult = await result.current.handlers.commit()
    })

    expect(commitResult).toBeUndefined()
    expect(result.current.states.error).toBe("Server error")
  })

  it("works out trades and reads again when the server lets it be changed", async () => {
    jest.useFakeTimers()
    try {
      const at = new Date(Date.now() + 60_000).toISOString()
      const waiting = makeExecution({
        status: "IN_PROGRESS",
        actions: { change: false, changeFrom: at, leaveOut: [] },
      })
      const open = {
        ...waiting,
        actions: { change: true, changeFrom: null, leaveOut: [] },
      }
      const { result } = await renderWithExecution(waiting)
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: open }),
      })

      await act(() => jest.advanceTimersByTimeAsync(59_000))
      expect(global.fetch).not.toHaveBeenCalled()
      await act(() => jest.advanceTimersByTimeAsync(2_000))

      expect(result.current.execution?.actions?.change).toBe(true)
      const asset = result.current.displayItems.find((i) => !i.isCash)!
      act(() => result.current.handlers.targetChange(asset.assetId, 0))
      const edited = result.current.displayItems.find(
        (i) => i.assetId === asset.assetId,
      )
      expect(edited?.deltaQuantity).toBe(-asset.snapshotQuantity)
    } finally {
      jest.useRealTimers()
    }
  })

  it("shows how far a refused commit got, and can leave a trade out", async () => {
    const { result } = await renderWithExecution(makeExecution())
    const fetchMock = jest.fn((_url: string, init?: RequestInit) =>
      Promise.resolve(
        init?.method === "POST"
          ? { ok: false, json: () => Promise.resolve({ message: "Refused" }) }
          : {
              ok: true,
              json: () =>
                Promise.resolve({
                  data: makeExecution({ status: "IN_PROGRESS" }),
                }),
            },
      ),
    )
    global.fetch = fetchMock as unknown as typeof fetch

    await act(async () => {
      await result.current.handlers.commit(["a2"])
    })

    const sent = fetchMock.mock.calls[0][1]?.body as string
    expect(JSON.parse(sent).leaveOut).toEqual(["a2"])
    expect(result.current.execution?.status).toBe("IN_PROGRESS")
    expect(result.current.states.error).toBe("Refused")
  })

  // --- Cash summary ---

  it("computes cash summary from display items", async () => {
    const exec = makeExecution({
      totalPortfolioValue: 10000,
      snapshotCashValue: 1000,
      items: [
        makeItem({
          assetId: "buy-asset",
          snapshotWeight: 0.3,
          snapshotValue: 3000,
          planTargetWeight: 0.5,
          snapshotPrice: 100,
        }),
        makeItem({
          assetId: "sell-asset",
          snapshotWeight: 0.5,
          snapshotValue: 5000,
          planTargetWeight: 0.3,
          snapshotPrice: 100,
        }),
        makeCashItem({
          assetId: "cash",
          snapshotWeight: 0.2,
          snapshotValue: 2000,
        }),
      ],
    })

    const { result } = await renderWithExecution(exec)

    expect(result.current.cashSummary.currentMarketValue).toBe(10000)
    expect(result.current.cashSummary.currentCash).toBe(1000)
  })

  // --- Projected weight (After %) ---

  it("raising a small position's target funds it via deposit and dilutes the other rows' projected weight", async () => {
    // Portfolio: big position 1000 (25% of 4000), small position 200 (5% of
    // 4000), a third untouched holding making up the remaining 2800 (70%),
    // cash 0. Plan target weights mirror snapshot weights so untouched rows
    // have zero delta unless overridden.
    const exec = makeExecution({
      totalPortfolioValue: 4000,
      snapshotCashValue: 0,
      items: [
        makeItem({
          id: "big",
          assetId: "big-asset",
          assetCode: "GOOG",
          snapshotWeight: 0.25,
          snapshotValue: 1000,
          planTargetWeight: 0.25,
          snapshotPrice: 100,
        }),
        makeItem({
          id: "small",
          assetId: "small-asset",
          assetCode: "MSFT",
          snapshotWeight: 0.05,
          snapshotValue: 200,
          planTargetWeight: 0.05,
          snapshotPrice: 100,
        }),
        makeItem({
          id: "rest",
          assetId: "rest-asset",
          assetCode: "OTHER",
          snapshotWeight: 0.7,
          snapshotValue: 2800,
          planTargetWeight: 0.7,
          snapshotPrice: 100,
        }),
        makeCashItem({
          assetId: "cash",
          snapshotWeight: 0,
          snapshotValue: 0,
          planTargetWeight: 0,
        }),
      ],
    })

    const { result } = await renderWithExecution(exec)

    act(() => {
      // 5% -> 10%
      result.current.handlers.targetChange("small-asset", 0.1)
    })

    const small = result.current.displayItems.find(
      (i) => i.assetId === "small-asset",
    )
    const big = result.current.displayItems.find(
      (i) => i.assetId === "big-asset",
    )

    // Funded by a deposit (no sales elsewhere): delta ~= +200
    expect(small?.deltaValue).toBeCloseTo(200, 5)

    // Big position's own value is untouched, but the portfolio total grows
    // by the deposit (4000 -> 4200), so its projected weight drops.
    expect(big?.deltaValue).toBeCloseTo(0, 5)
    expect(big?.projectedWeight).toBeCloseTo(1000 / 4200, 4)

    // All (non-excluded) rows' projected weights sum to ~100%.
    const total = result.current.displayItems.reduce(
      (sum, item) => sum + (item.projectedWeight ?? 0),
      0,
    )
    expect(total).toBeCloseTo(1, 5)
  })

  it("landing with no overrides never yields a nonzero deltaQuantity from proportional-scaling float noise", async () => {
    // Three equal-weight holdings whose planTargetWeight mirrors current
    // weight (as an AD_HOC execution seeds it) sum to 0.8999999999999999 in
    // floating point rather than an exact 0.9 — the proportional-scaling
    // formula (planTargetWeight / totalPlanTargetWeights * availableForAssets)
    // then lands effectiveTarget a few 1e-15 pp off snapshotWeight even
    // though nothing was edited. deltaQuantity rounds that residual to a
    // whole share, which must resolve to 0 (not a phantom +/-1) so the
    // "Delta" column stays neutral on landing.
    const exec = makeExecution({
      totalPortfolioValue: 10000,
      snapshotCashValue: 1000,
      items: [
        makeItem({
          id: "a",
          assetId: "a-asset",
          assetCode: "AAA",
          snapshotWeight: 0.3,
          snapshotValue: 3000,
          planTargetWeight: 0.3,
          snapshotPrice: 100,
        }),
        makeItem({
          id: "b",
          assetId: "b-asset",
          assetCode: "BBB",
          snapshotWeight: 0.3,
          snapshotValue: 3000,
          planTargetWeight: 0.3,
          snapshotPrice: 100,
        }),
        makeItem({
          id: "c",
          assetId: "c-asset",
          assetCode: "CCC",
          snapshotWeight: 0.3,
          snapshotValue: 3000,
          planTargetWeight: 0.3,
          snapshotPrice: 100,
        }),
        makeCashItem({
          assetId: "cash",
          snapshotWeight: 0.1,
          snapshotValue: 1000,
          planTargetWeight: 0.1,
        }),
      ],
    })

    const { result } = await renderWithExecution(exec)

    for (const item of result.current.displayItems) {
      if (!item.isCash) {
        expect(item.deltaQuantity).toBe(0)
      }
    }
  })

  it("internal shuffle funded by an offsetting sale leaves projected total and untouched rows' weight unchanged", async () => {
    // Sell 300 from X, buy 300 into Y — self-funded, cash stays positive and
    // unchanged, so the projected total should equal the snapshot total and
    // the untouched row Z's projected weight should equal its current weight.
    const exec = makeExecution({
      totalPortfolioValue: 5000,
      snapshotCashValue: 1000,
      items: [
        makeItem({
          id: "x",
          assetId: "x-asset",
          assetCode: "X",
          snapshotWeight: 0.2,
          snapshotValue: 1000,
          planTargetWeight: 0.2,
          snapshotPrice: 100,
        }),
        makeItem({
          id: "y",
          assetId: "y-asset",
          assetCode: "Y",
          snapshotWeight: 0.2,
          snapshotValue: 1000,
          planTargetWeight: 0.2,
          snapshotPrice: 100,
        }),
        makeItem({
          id: "z",
          assetId: "z-asset",
          assetCode: "Z",
          snapshotWeight: 0.4,
          snapshotValue: 2000,
          planTargetWeight: 0.4,
          snapshotPrice: 100,
        }),
        makeCashItem({
          assetId: "cash",
          snapshotWeight: 0.2,
          snapshotValue: 1000,
          planTargetWeight: 0.2,
        }),
      ],
    })

    const { result } = await renderWithExecution(exec)

    act(() => {
      result.current.handlers.targetChange("x-asset", 0.14) // sell 300
      result.current.handlers.targetChange("y-asset", 0.26) // buy 300
    })

    const z = result.current.displayItems.find((i) => i.assetId === "z-asset")
    const cash = result.current.displayItems.find((i) => i.isCash)

    expect(result.current.cashSummary.projectedCash).toBeCloseTo(1000, 5)
    expect(cash?.projectedWeight).toBeCloseTo(1000 / 5000, 5)

    // Untouched row's projected weight is unchanged from its snapshot weight.
    expect(z?.projectedWeight).toBeCloseTo(z!.snapshotWeight, 5)

    const total = result.current.displayItems.reduce(
      (sum, item) => sum + (item.projectedWeight ?? 0),
      0,
    )
    expect(total).toBeCloseTo(1, 5)
  })

  it("excludes an excluded/PRIVATE row from the projected-total denominator and its own projected weight", async () => {
    const exec = makeExecution({
      totalPortfolioValue: 5000,
      snapshotCashValue: 1000,
      items: [
        makeItem({
          id: "priv",
          assetId: "private-asset",
          assetCode: "PRIV",
          snapshotWeight: 0,
          snapshotValue: 500,
          planTargetWeight: 0,
          snapshotPrice: 100,
          excluded: true,
        }),
        makeItem({
          id: "a1",
          assetId: "a1",
          assetCode: "A1",
          snapshotWeight: 0.6,
          snapshotValue: 3000,
          planTargetWeight: 0.6,
          snapshotPrice: 100,
        }),
        makeCashItem({
          assetId: "cash",
          snapshotWeight: 0.2,
          snapshotValue: 1000,
          planTargetWeight: 0.2,
        }),
      ],
    })

    const { result } = await renderWithExecution(exec)

    const priv = result.current.displayItems.find(
      (i) => i.assetId === "private-asset",
    )
    expect(priv?.projectedWeight).toBeNull()

    const total = result.current.displayItems.reduce(
      (sum, item) => sum + (item.projectedWeight ?? 0),
      0,
    )
    expect(total).toBeCloseTo(1, 5)
  })

  // --- Brokers ---

  it("derives brokers from SWR data", () => {
    const broker1 = { id: "b1", name: "IB" }
    const broker2 = { id: "b2", name: "Schwab" }

    mockUseSwr.mockImplementation((() => ({
      data: { data: [broker1, broker2] },
      isLoading: false,
      error: undefined,
    })) as unknown as typeof useSwr)

    const { result } = renderHook(() =>
      useRebalanceExecution({ portfolioIds: [] }),
    )

    expect(result.current.brokers).toEqual([broker1, broker2])
  })

  // --- Selection state ---

  it("manages selectedBrokerId state", () => {
    const { result } = renderHook(() =>
      useRebalanceExecution({ portfolioIds: [] }),
    )

    expect(result.current.selectedBrokerId).toBeUndefined()

    act(() => {
      result.current.setSelectedBrokerId("broker-1")
    })

    expect(result.current.selectedBrokerId).toBe("broker-1")
  })

  // --- Error handling ---

  it("setError updates error state", () => {
    const { result } = renderHook(() =>
      useRebalanceExecution({ portfolioIds: [] }),
    )

    act(() => {
      result.current.handlers.setError("Something went wrong")
    })

    expect(result.current.states.error).toBe("Something went wrong")

    act(() => {
      result.current.handlers.setError(null)
    })

    expect(result.current.states.error).toBeNull()
  })

  // --- Load with overrides from server ---

  it("initializes local overrides from existing execution items", async () => {
    const exec = makeExecution({
      items: [
        makeItem({
          assetId: "a1",
          hasOverride: true,
          effectiveTarget: 0.75,
          snapshotWeight: 0.5,
          snapshotValue: 5000,
          planTargetWeight: 0.6,
          snapshotPrice: 100,
        }),
        makeItem({
          assetId: "a2",
          excluded: true,
          snapshotWeight: 0.4,
          snapshotValue: 4000,
          planTargetWeight: 0.3,
          snapshotPrice: 50,
        }),
        makeCashItem({ assetId: "cash" }),
      ],
    })

    const { result } = await renderWithExecution(exec)

    // a1 has override => effectiveTarget should be 0.75
    const item1 = result.current.displayItems.find((i) => i.assetId === "a1")
    expect(item1?.effectiveTarget).toBe(0.75)

    // a2 is excluded
    const item2 = result.current.displayItems.find((i) => i.assetId === "a2")
    expect(item2?.isExcluded).toBe(true)
  })

  // --- originalTarget seeding + per-row reset ---

  it("seeds originalTarget from the loaded execution's effectiveTarget, independent of hasOverride", async () => {
    const exec = makeExecution({
      items: [
        makeItem({
          assetId: "a1",
          hasOverride: true,
          effectiveTarget: 0.75,
        }),
        makeItem({ assetId: "a2", effectiveTarget: 0.4, hasOverride: false }),
        makeCashItem({ assetId: "cash" }),
      ],
    })

    const { result } = await renderWithExecution(exec)

    expect(
      result.current.displayItems.find((i) => i.assetId === "a1")
        ?.originalTarget,
    ).toBe(0.75)
    expect(
      result.current.displayItems.find((i) => i.assetId === "a2")
        ?.originalTarget,
    ).toBe(0.4)
  })

  it("seeds originalTarget from the return-adjusted target on a newly-created execution", async () => {
    const exec = makeExecution({
      id: "new-exec-1",
      items: [
        makeItem({
          assetId: "a1",
          returnAdjustedTarget: 0.55,
          effectiveTarget: 0.6,
        }),
        makeCashItem({ assetId: "cash" }),
      ],
    })
    ;(global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ data: exec }),
    })

    const { result } = renderHook(() =>
      useRebalanceExecution({
        planId: "plan-1",
        portfolioIds: ["portfolio-1"],
      }),
    )
    await act(async () => {})

    // Non-cash item seeded from returnAdjustedTarget x the 90% not in cash (matches the applied
    // override); cash has none, so it falls back to its own effectiveTarget.
    expect(
      result.current.displayItems.find((i) => i.assetId === "a1")
        ?.originalTarget,
    ).toBe(0.495)
    expect(
      result.current.displayItems.find((i) => i.assetId === "cash")
        ?.originalTarget,
    ).toBe(exec.items.find((i) => i.assetId === "cash")!.effectiveTarget)
  })

  it("resetTarget restores a single row's target to its seeded original, undoing any later edits", async () => {
    const exec = makeExecution({
      items: [
        makeItem({ assetId: "a1", effectiveTarget: 0.5 }),
        makeCashItem({ assetId: "cash" }),
      ],
    })
    const { result } = await renderWithExecution(exec)

    act(() => {
      result.current.handlers.targetChange("a1", 0.9)
    })
    expect(
      result.current.displayItems.find((i) => i.assetId === "a1")
        ?.effectiveTarget,
    ).toBe(0.9)

    act(() => {
      result.current.handlers.resetTarget("a1")
    })
    expect(
      result.current.displayItems.find((i) => i.assetId === "a1")
        ?.effectiveTarget,
    ).toBe(0.5)
  })

  // --- setIncludeAll (select-all header checkbox) ---

  it("setIncludeAll(false) excludes every non-cash, non-locked row and leaves locked rows untouched", async () => {
    const exec = makeExecution({
      items: [
        makeItem({ assetId: "a1", excluded: false, locked: false }),
        makeItem({ assetId: "a2", excluded: false, locked: false }),
        makeItem({ assetId: "locked-1", excluded: false, locked: true }),
        makeCashItem({ assetId: "cash" }),
      ],
    })
    const { result } = await renderWithExecution(exec)

    act(() => {
      result.current.handlers.setIncludeAll(false)
    })

    const byId = (id: string): boolean | undefined =>
      result.current.displayItems.find((i) => i.assetId === id)?.isExcluded
    expect(byId("a1")).toBe(true)
    expect(byId("a2")).toBe(true)
    // Locked row's exclusion is never touched by the bulk action.
    expect(byId("locked-1")).toBe(false)
    // Cash isn't a toggleable row either.
    expect(byId("cash")).toBe(false)
  })

  it("setIncludeAll(true) re-includes previously-excluded eligible rows, still leaving locked rows alone", async () => {
    // a1/a2 start included at load (NOT server-excluded) and are excluded
    // locally by the user mid-session — this is what the test exercises:
    // a locally-excluded row is re-includable. A row that was ALREADY
    // excluded=true in the server payload at load is a different case (the
    // isPrivate-undefined fallback immunity — see the PRIVATE-row tests
    // below), so it's deliberately not used here.
    const exec = makeExecution({
      items: [
        makeItem({ assetId: "a1", excluded: false }),
        makeItem({ assetId: "a2", excluded: false }),
        makeItem({ assetId: "locked-1", excluded: true, locked: true }),
        makeCashItem({ assetId: "cash" }),
      ],
    })
    const { result } = await renderWithExecution(exec)

    act(() => {
      result.current.handlers.excludeToggle("a1")
      result.current.handlers.excludeToggle("a2")
    })

    act(() => {
      result.current.handlers.setIncludeAll(true)
    })

    const byId = (id: string): boolean | undefined =>
      result.current.displayItems.find((i) => i.assetId === id)?.isExcluded
    expect(byId("a1")).toBe(false)
    expect(byId("a2")).toBe(false)
    expect(byId("locked-1")).toBe(true)
  })

  // --- PRIVATE row immunity (isPrivate) ---

  it("setIncludeAll(true) never re-includes an isPrivate row, even from an indeterminate mixed state", async () => {
    // a1 carries an explicit isPrivate: false (a real, current-backend
    // response) so it's unambiguously a normal row, distinct from the
    // isPrivate-undefined fallback case covered separately below.
    const exec = makeExecution({
      items: [
        makeItem({ assetId: "a1", excluded: true, isPrivate: false }),
        makeItem({ assetId: "cpf-1", excluded: true, isPrivate: true }),
        makeCashItem({ assetId: "cash" }),
      ],
    })
    const { result } = await renderWithExecution(exec)

    act(() => {
      result.current.handlers.setIncludeAll(true)
    })

    const byId = (id: string): boolean | undefined =>
      result.current.displayItems.find((i) => i.assetId === id)?.isExcluded
    expect(byId("a1")).toBe(false)
    // The isPrivate row stays excluded regardless of direction.
    expect(byId("cpf-1")).toBe(true)
  })

  it("setIncludeAll(false) leaves an isPrivate row excluded (no-op, already excluded)", async () => {
    const exec = makeExecution({
      items: [
        makeItem({ assetId: "a1", excluded: false }),
        makeItem({ assetId: "cpf-1", excluded: true, isPrivate: true }),
        makeCashItem({ assetId: "cash" }),
      ],
    })
    const { result } = await renderWithExecution(exec)

    act(() => {
      result.current.handlers.setIncludeAll(false)
    })

    const byId = (id: string): boolean | undefined =>
      result.current.displayItems.find((i) => i.assetId === id)?.isExcluded
    expect(byId("a1")).toBe(true)
    expect(byId("cpf-1")).toBe(true)
  })

  it("excludeToggle is a no-op for an isPrivate row (belt-and-braces against a stray call)", async () => {
    const exec = makeExecution({
      items: [
        makeItem({ assetId: "cpf-1", excluded: true, isPrivate: true }),
        makeCashItem({ assetId: "cash" }),
      ],
    })
    const { result } = await renderWithExecution(exec)

    act(() => {
      result.current.handlers.excludeToggle("cpf-1")
    })

    const item = result.current.displayItems.find((i) => i.assetId === "cpf-1")
    expect(item?.isExcluded).toBe(true)
    expect(result.current.states.hasChanges).toBe(false)
  })

  it("fallback (no isPrivate field anywhere): setIncludeAll(true) leaves a row that arrived server-excluded at load untouched", async () => {
    // Old backend hasn't deployed isPrivate yet — every item has
    // isPrivate === undefined. The row that was excluded=true in the
    // server payload at load time must stay immune to the bulk toggle,
    // same as a real isPrivate row would be. a1 arrived included at load,
    // so it's a normal row under the same fallback — it toggles freely.
    const exec = makeExecution({
      items: [
        makeItem({ assetId: "a1", excluded: false }),
        makeItem({ assetId: "cpf-1", excluded: true }),
        makeCashItem({ assetId: "cash" }),
      ],
    })
    const { result } = await renderWithExecution(exec)

    act(() => {
      result.current.handlers.setIncludeAll(true)
    })

    const byId = (id: string): boolean | undefined =>
      result.current.displayItems.find((i) => i.assetId === id)?.isExcluded
    expect(byId("a1")).toBe(false)
    // Was server-excluded at load, isPrivate undefined -> immune fallback.
    expect(byId("cpf-1")).toBe(true)
  })

  it("fallback: a row that was NOT excluded at load (isPrivate undefined) is a normal toggleable row", async () => {
    const exec = makeExecution({
      items: [
        makeItem({ assetId: "a1", excluded: false }),
        makeItem({ assetId: "a2", excluded: false }),
        makeCashItem({ assetId: "cash" }),
      ],
    })
    const { result } = await renderWithExecution(exec)

    act(() => {
      result.current.handlers.setIncludeAll(false)
    })

    const byId = (id: string): boolean | undefined =>
      result.current.displayItems.find((i) => i.assetId === id)?.isExcluded
    expect(byId("a1")).toBe(true)
    expect(byId("a2")).toBe(true)
  })

  it("handleSave omits isPrivate rows from itemUpdates", async () => {
    const exec = makeExecution({
      items: [
        makeItem({ assetId: "a1", excluded: false }),
        makeItem({ assetId: "cpf-1", excluded: true, isPrivate: true }),
        makeCashItem({ assetId: "cash" }),
      ],
    })
    const { result } = await renderWithExecution(
      exec,
      {},
      { ok: true, data: { data: exec } },
    )

    act(() => {
      result.current.handlers.targetChange("a1", 0.7)
    })

    await act(async () => {
      await result.current.handlers.save()
    })

    const putCall = (global.fetch as jest.Mock).mock.calls.find(
      ([url, opts]) =>
        url === "/api/rebalance/executions/exec-1" && opts?.method === "PUT",
    )
    expect(putCall).toBeDefined()
    const body = JSON.parse(putCall![1].body)
    const cpfUpdate = body.itemUpdates.find(
      (u: { assetId: string }) => u.assetId === "cpf-1",
    )
    expect(cpfUpdate).toBeUndefined()
    const a1Update = body.itemUpdates.find(
      (u: { assetId: string }) => u.assetId === "a1",
    )
    expect(a1Update).toBeDefined()
  })

  it("displayItems flags isImmune for an isPrivate row and for a fallback server-excluded-at-load row, but not for a normal row", async () => {
    const exec = makeExecution({
      items: [
        makeItem({ assetId: "a1", excluded: false }),
        makeItem({ assetId: "cpf-1", excluded: true, isPrivate: true }),
        makeItem({ assetId: "fallback-1", excluded: true }),
        makeCashItem({ assetId: "cash" }),
      ],
    })
    const { result } = await renderWithExecution(exec)

    const byId = (id: string): boolean | undefined =>
      result.current.displayItems.find((i) => i.assetId === id)?.isImmune
    expect(byId("a1")).toBe(false)
    expect(byId("cpf-1")).toBe(true)
    expect(byId("fallback-1")).toBe(true)
  })
})

// --- Commit: the portfolio decides settlement (svc-rebalance#87) ---
describe("commit: broker", () => {
  // A sibling of the main describe, so it resets the mocks itself.
  beforeEach(() => {
    mockUseSwr.mockReset()
    global.fetch = jest.fn()
  })

  const brokers = [
    {
      id: "broker-1",
      name: "IBKR",
      settlementAccounts: [
        { currencyCode: "USD", accountId: "cash-asset-usd" },
      ],
    },
    { id: "broker-2", name: "Schwab", settlementAccounts: [] },
  ]

  /** The user's brokers and the portfolio, which is undefined when it cannot be read. */
  const mockSettings = (owned: unknown[], portfolio?: unknown): void => {
    const answers: Record<string, unknown> = {
      "/api/brokers?includeAccounts=true": owned,
      "/api/portfolios/p1": portfolio,
    }
    mockUseSwr.mockImplementation(((key: string) => ({
      data: answers[key] ? { data: answers[key] } : undefined,
    })) as unknown as typeof useSwr)
  }

  /** The body of a commit, the user having picked a broker or not. */
  const commitBody = async (
    defaultBrokerId: string | null,
    pick?: string,
    owned: unknown[] = brokers,
  ): Promise<Record<string, unknown>> => {
    mockSettings(owned, { id: "p1", defaultBrokerId })
    const { result } = await renderWithExecution(
      makeExecution({ currency: "USD", portfolioIds: ["p1", "p2"] }),
      {},
      { ok: true, data: { data: { transactionsCreated: 1 } } },
    )
    if (pick) act(() => result.current.setSelectedBrokerId(pick))
    await act(async () => {
      await result.current.handlers.commit()
    })
    const call = (global.fetch as jest.Mock).mock.calls.find(
      ([url]) => url === "/api/rebalance/executions/exec-1/commit",
    )
    return JSON.parse(call[1].body)
  }

  it("starts at the default broker of the portfolio being committed to", async () => {
    expect(await commitBody("broker-2")).toEqual({
      portfolioId: "p1",
      transactionStatus: "PROPOSED",
      brokerId: "broker-2",
    })
  })

  it("sends the broker picked and leaves the cash account to its settings", async () => {
    expect(await commitBody("broker-2", "broker-1")).toEqual({
      portfolioId: "p1",
      transactionStatus: "PROPOSED",
      brokerId: "broker-1",
    })
  })

  it("names no broker when neither the portfolio nor the user does", async () => {
    expect(await commitBody(null)).toEqual({
      portfolioId: "p1",
      transactionStatus: "PROPOSED",
    })
  })

  it("starts at the only broker when the portfolio has no default", async () => {
    const body = await commitBody(null, undefined, [brokers[0]])
    expect(body.brokerId).toBe("broker-1")
  })

  it("leaves a default broker the user does not own to the portfolio", async () => {
    const body = await commitBody("someone-elses", undefined, [brokers[0]])
    expect(body).not.toHaveProperty("brokerId")
  })

  it.each([
    ["the user's own", { id: "p1", defaultBrokerId: "broker-2" }, undefined],
    [
      "not the user's",
      { id: "p1", defaultBrokerId: "someone-elses" },
      "PORTFOLIO_DEFAULT",
    ],
    ["not set", { id: "p1", defaultBrokerId: null }, "NO_ACCOUNT"],
    ["not known", undefined, "PORTFOLIO_DEFAULT"],
  ])(
    "says what naming no broker means when the default is %s",
    async (_, portfolio, expected) => {
      mockSettings(brokers, portfolio)
      const { result } = await renderWithExecution(
        makeExecution({ portfolioIds: ["p1"] }),
      )
      expect(result.current.withoutBroker).toBe(expected)
    },
  )
})

describe("an execution with booked trades", () => {
  it.each(["save", "refresh"] as const)(
    "gives the server's reason for refusing to %s",
    async (change) => {
      setupSwrMocks()
      const { result } = await renderWithExecution(
        makeExecution({ status: "IN_PROGRESS" }),
        {},
        {
          ok: false,
          status: 400,
          data: { message: "Some of its trades are already booked" },
        },
      )
      await act(async () => {
        await result.current.handlers[change]()
      })
      expect(result.current.states.error).toContain("already booked")
    },
  )
})

// Money in an execution is all in its own currency, snapshotPrice included.
// `priceCurrency` only says what `nativePrice` is in, so it must not change any
// figure here.
describe("mixed-currency client math (#1154/#1156)", () => {
  it("a) an asset priced in USD inside an SGD-reporting execution: trades are sized at the SGD snapshotPrice", async () => {
    const exec = makeExecution({
      currency: "SGD",
      totalPortfolioValue: 10000,
      snapshotCashValue: 1000,
      items: [
        makeItem({
          id: "usd-item",
          assetId: "usd-asset",
          assetCode: "AAPL",
          priceCurrency: "USD",
          snapshotWeight: 0.5,
          snapshotValue: 5000,
          snapshotPrice: 100,
          planTargetWeight: 0.6,
          isCash: false,
        }),
        makeCashItem({
          assetId: "cash",
          priceCurrency: "SGD",
          snapshotWeight: 0.1,
          snapshotValue: 1000,
          planTargetWeight: 0.1,
        }),
      ],
    })

    const { result } = await renderWithExecution(exec)

    const usdItem = result.current.displayItems.find(
      (i) => i.assetId === "usd-asset",
    )
    // No override, no other non-cash items: proportional scaling collapses
    // to (planTargetWeight / totalPlanTargetWeights) * availableForAssets
    // = (0.6 / 0.6) * (1 - 0.1) = 0.9.
    expect(usdItem?.effectiveTarget).toBeCloseTo(0.9, 10)
    // targetValue = 10000 (SGD) * 0.9 = 9000 (SGD); deltaValue = 9000 - 5000
    // (the item's own snapshotValue, also nominally SGD per the DTO) = 4000.
    expect(usdItem?.deltaValue).toBeCloseTo(4000, 6)
    // deltaQuantity = round(deltaValue / snapshotPrice) = round(4000 / 100)
    // = 40. Both are SGD.
    expect(usdItem?.deltaQuantity).toBe(40)

    // Cash summary: the 4000 buy has to be funded from somewhere. Nothing
    // was sold, cashPositionChange is 0 (cash target == current), so the
    // hook reports a deposit requirement of exactly that delta.
    expect(result.current.cashSummary.cashForPurchases).toBeCloseTo(4000, 6)
    expect(result.current.cashSummary.cashFromSales).toBe(0)
    expect(result.current.cashSummary.netImpact).toBeCloseTo(-4000, 6)
    // projectedCash is unclamped and goes negative -- "needs a deposit".
    expect(result.current.cashSummary.projectedCash).toBeCloseTo(-3000, 6)

    // projectedWeight: excluded rows aside, projectedTotal only ever sums
    // snapshotValue + deltaValue across items. Cash
    // is clamped to 0 (can't fund the deposit from itself), so the USD item
    // ends up owning 100% of the projected total.
    expect(usdItem?.projectedWeight).toBeCloseTo(1, 6)
    const cash = result.current.displayItems.find((i) => i.isCash)
    expect(cash?.projectedValue).toBe(0)
    expect(cash?.projectedWeight).toBe(0)
  })

  it("b) a plan-only asset (no held position) quoted in EUR inside an SGD-reporting execution is sized at its SGD snapshotPrice", async () => {
    const exec = makeExecution({
      currency: "SGD",
      totalPortfolioValue: 10000,
      snapshotCashValue: 1000,
      items: [
        makeItem({
          id: "held",
          assetId: "held-asset",
          assetCode: "MSFT",
          priceCurrency: "USD",
          snapshotWeight: 0.9,
          snapshotValue: 9000,
          snapshotPrice: 100,
          planTargetWeight: 0.5,
          isCash: false,
        }),
        makeItem({
          id: "plan-only",
          assetId: "eur-planonly-asset",
          assetCode: "SAP",
          priceCurrency: "EUR",
          // Not currently held: zero snapshot position, but still carries a
          // plan target weight, exactly like a brand-new model addition.
          snapshotWeight: 0,
          snapshotValue: 0,
          snapshotQuantity: 0,
          snapshotPrice: 50,
          planTargetWeight: 0.5,
          isCash: false,
        }),
        makeCashItem({
          assetId: "cash",
          priceCurrency: "SGD",
          snapshotWeight: 0.1,
          snapshotValue: 1000,
          planTargetWeight: 0.1,
        }),
      ],
    })

    const { result } = await renderWithExecution(exec)

    const planOnly = result.current.displayItems.find(
      (i) => i.assetId === "eur-planonly-asset",
    )
    // totalPlanTargetWeights (non-cash) = 0.5 + 0.5 = 1.0; availableForAssets
    // = 0.9; effectiveTarget = (0.5 / 1.0) * 0.9 = 0.45 for both non-cash rows.
    expect(planOnly?.effectiveTarget).toBeCloseTo(0.45, 10)
    // targetValue = 10000 * 0.45 = 4500 (SGD); deltaValue = 4500 - 0 = 4500,
    // even though the asset has never been held and trades in EUR.
    expect(planOnly?.deltaValue).toBeCloseTo(4500, 6)
    // deltaQuantity = round(4500 / 50) = 90 shares. Both are SGD.
    expect(planOnly?.deltaQuantity).toBe(90)

    const held = result.current.displayItems.find(
      (i) => i.assetId === "held-asset",
    )
    expect(held?.effectiveTarget).toBeCloseTo(0.45, 10)
    expect(held?.deltaValue).toBeCloseTo(-4500, 6)
    expect(held?.deltaQuantity).toBe(-45)

    // This scenario happens to be self-funding (sale of `held` == purchase
    // of `plan-only`), so cash is untouched and the projected weights land
    // exactly on the target weights.
    expect(result.current.cashSummary.netImpact).toBeCloseTo(0, 6)
    expect(result.current.cashSummary.projectedCash).toBeCloseTo(1000, 6)
    expect(planOnly?.projectedWeight).toBeCloseTo(0.45, 6)
    expect(held?.projectedWeight).toBeCloseTo(0.45, 6)
  })

  it("c) two portfolios with different native currencies make one item list in the execution currency", async () => {
    // The server converts every portfolio's values to the execution currency,
    // so items from different portfolios add up directly.
    const exec = makeExecution({
      portfolioIds: ["portfolio-usd", "portfolio-sgd"],
      currency: "SGD",
      totalPortfolioValue: 20000,
      snapshotCashValue: 2000,
      items: [
        makeItem({
          id: "usd-port-item",
          assetId: "usd-port-asset",
          assetCode: "VOO",
          priceCurrency: "USD",
          snapshotWeight: 0.4,
          snapshotValue: 8000,
          snapshotPrice: 200,
          planTargetWeight: 0.45,
          isCash: false,
        }),
        makeItem({
          id: "sgd-port-item",
          assetId: "sgd-port-asset",
          assetCode: "ES3",
          priceCurrency: "SGD",
          snapshotWeight: 0.5,
          snapshotValue: 10000,
          snapshotPrice: 500,
          planTargetWeight: 0.45,
          isCash: false,
        }),
        makeCashItem({
          assetId: "cash",
          priceCurrency: "SGD",
          snapshotWeight: 0.1,
          snapshotValue: 2000,
          planTargetWeight: 0.1,
        }),
      ],
    })

    const { result } = await renderWithExecution(exec)
    expect(result.current.execution?.portfolioIds).toEqual([
      "portfolio-usd",
      "portfolio-sgd",
    ])

    const usdItem = result.current.displayItems.find(
      (i) => i.assetId === "usd-port-asset",
    )
    const sgdItem = result.current.displayItems.find(
      (i) => i.assetId === "sgd-port-asset",
    )

    // totalPlanTargetWeights = 0.45 + 0.45 = 0.9 = availableForAssets, so
    // effectiveTarget == planTargetWeight for both, unaffected by which
    // portfolio (or currency) each item nominally came from.
    expect(usdItem?.effectiveTarget).toBeCloseTo(0.45, 10)
    expect(sgdItem?.effectiveTarget).toBeCloseTo(0.45, 10)

    // targetValue = 20000 * 0.45 = 9000 for both.
    expect(usdItem?.deltaValue).toBeCloseTo(1000, 6) // 9000 - 8000
    expect(sgdItem?.deltaValue).toBeCloseTo(-1000, 6) // 9000 - 10000
    // deltaQuantity = deltaValue / snapshotPrice, both in SGD.
    expect(usdItem?.deltaQuantity).toBe(5) // round(1000 / 200)
    expect(sgdItem?.deltaQuantity).toBe(-2) // round(-1000 / 500)

    // Self-funding across the two portfolios' items: cash is untouched.
    expect(result.current.cashSummary.cashFromSales).toBeCloseTo(1000, 6)
    expect(result.current.cashSummary.cashForPurchases).toBeCloseTo(1000, 6)
    expect(result.current.cashSummary.netImpact).toBeCloseTo(0, 6)

    const total = result.current.displayItems.reduce(
      (sum, item) => sum + (item.projectedWeight ?? 0),
      0,
    )
    expect(total).toBeCloseTo(1, 5)
  })
})

// These figures are the ones svc-rebalance's RebalanceEngine gives for the same
// inputs. The screen shows them while the user edits, and the server books its own.
describe("client math matches the server's engine", () => {
  const find = (items: DisplayItem[], assetId: string): DisplayItem =>
    items.find((i) => i.assetId === assetId)!

  const held = (
    assetId: string,
    weight: number,
    value: number,
    overrides: Partial<ExecutionItemDto> = {},
  ): ExecutionItemDto =>
    makeItem({
      id: assetId,
      assetId,
      snapshotWeight: weight,
      snapshotValue: value,
      planTargetWeight: weight,
      effectiveTarget: weight,
      ...overrides,
    })

  /** 10,000 in all: a 5,000, b 4,000, cash 1,000. The plan is what is held. */
  const balanced = (overrides: Partial<ExecutionDto> = {}): ExecutionDto =>
    makeExecution({
      items: [held("a", 0.5, 5000), held("b", 0.4, 4000), makeCashItem()],
      ...overrides,
    })

  it("values a trade at the whole shares it buys", async () => {
    const { result } = await renderWithExecution(
      balanced({
        items: [
          held("a", 0.5, 5000, { snapshotPrice: 300, planTargetWeight: 0.6 }),
          held("b", 0.4, 4000, { planTargetWeight: 0.3 }),
          makeCashItem(),
        ],
      }),
    )

    const a = find(result.current.displayItems, "a")
    expect(a.deltaQuantity).toBe(3)
    expect(a.deltaValue).toBe(900)
    expect(result.current.cashSummary.cashForPurchases).toBe(900)
    expect(result.current.cashSummary.projectedCash).toBe(1100)
  })

  it("sells exactly what is held, odd fraction included, on a full exit", async () => {
    const { result } = await renderWithExecution(
      balanced({
        items: [
          held("a", 0.5, 5040, { snapshotQuantity: 50.4 }),
          held("b", 0.4, 3960),
          makeCashItem(),
        ],
      }),
    )

    act(() => result.current.handlers.targetChange("a", 0))

    const a = find(result.current.displayItems, "a")
    expect(a.deltaQuantity).toBe(-50.4)
    expect(a.deltaValue).toBe(-5040)
  })

  it("leaves a trade at or below the action threshold out of the trades and the cash", async () => {
    const { result } = await renderWithExecution(
      balanced({ actionThreshold: 100 }),
    )

    act(() => result.current.handlers.targetChange("a", 0.51))
    expect(result.current.activeItems).toHaveLength(0)
    expect(find(result.current.displayItems, "a").deltaQuantity).toBe(0)
    expect(result.current.cashSummary.cashForPurchases).toBe(0)

    act(() => result.current.handlers.targetChange("a", 0.52))
    expect(result.current.activeItems.map((i) => i.assetId)).toEqual(["a"])
    expect(result.current.cashSummary.cashForPurchases).toBe(200)
  })

  it("trades small amounts in a small portfolio", async () => {
    const { result } = await renderWithExecution(
      balanced({
        totalPortfolioValue: 1000,
        snapshotCashValue: 100,
        actionThreshold: 1,
        items: [
          held("a", 0.5, 500, { snapshotPrice: 10 }),
          held("b", 0.4, 400, { snapshotPrice: 10 }),
          makeCashItem({ snapshotValue: 100 }),
        ],
      }),
    )

    act(() => result.current.handlers.targetChange("a", 0.55))

    expect(result.current.activeItems.map((i) => i.assetId)).toEqual(["a"])
  })

  it("projects the cash the sales leave when the cash target is raised", async () => {
    const { result } = await renderWithExecution(balanced())

    act(() => result.current.handlers.setAllToZero())

    expect(result.current.cashSummary.cashFromSales).toBe(9000)
    expect(result.current.cashSummary.targetCash).toBe(10000)
    expect(result.current.cashSummary.netImpact).toBe(0)
    expect(result.current.cashSummary.projectedCash).toBe(10000)
  })

  it("keeps a private asset out of the targets the others share", async () => {
    const { result } = await renderWithExecution(
      balanced({
        items: [
          held("a", 0.9, 9000),
          held("cpf", 0, 5000, { planTargetWeight: 0.3, isPrivate: true }),
          makeCashItem(),
        ],
      }),
    )

    expect(find(result.current.displayItems, "a").effectiveTarget).toBe(0.9)
    const cpf = find(result.current.displayItems, "cpf")
    expect(cpf.effectiveTarget).toBe(0)
    expect(cpf.deltaValue).toBe(0)
  })

  it("leaves room for the cash held when targets are return-adjusted", async () => {
    const { result } = await renderWithExecution(
      balanced({
        items: [
          held("a", 0.5, 5000, { returnAdjustedTarget: 0.6 }),
          held("b", 0.4, 4000, { returnAdjustedTarget: 0.4 }),
          makeCashItem(),
        ],
      }),
    )

    act(() => result.current.handlers.setAllToAdjusted())

    const { displayItems, cashSummary } = result.current
    expect(find(displayItems, "a").effectiveTarget).toBe(0.54)
    expect(
      displayItems.reduce((sum, i) => sum + i.effectiveTarget, 0),
    ).toBeCloseTo(1, 6)
    expect(cashSummary.netImpact).toBe(0)
  })

  it("asks to save the return-adjusted targets it seeds on create", async () => {
    mockFetchWithExecution(balanced())
    const { result } = renderHook(() =>
      useRebalanceExecution({ planId: "plan-1", portfolioIds: ["p"] }),
    )
    await act(async () => {})

    expect(result.current.states.hasChanges).toBe(true)
  })

  it("has nothing to save on a new ad-hoc execution", async () => {
    const adhocItem = (id: string, weight: number): ExecutionItemDto => ({
      ...held(id, weight, weight * 10000),
      returnAdjustedTarget: undefined,
    })
    mockFetchWithExecution(
      balanced({
        planId: null,
        items: [adhocItem("a", 0.5), adhocItem("b", 0.4), makeCashItem()],
      }),
    )
    const { result } = renderHook(() =>
      useRebalanceExecution({
        portfolioIds: ["p"],
        adhoc: true,
        currency: "USD",
      }),
    )
    await act(async () => {})

    expect(result.current.states.hasChanges).toBe(false)
    expect(result.current.activeItems).toHaveLength(0)
  })

  it("tells the server to drop an override that was reset to the plan", async () => {
    const exec = balanced({
      items: [
        held("a", 0.5, 5000, { hasOverride: true, effectiveTarget: 0.2 }),
        held("b", 0.4, 4000),
        makeCashItem(),
      ],
    })
    const { result } = await renderWithExecution(
      exec,
      {},
      { ok: true, data: { data: exec } },
    )

    act(() => result.current.handlers.setAllToTarget())
    act(() => result.current.handlers.targetChange("b", 0.3))
    await act(async () => {
      await result.current.handlers.save()
    })

    const body = JSON.parse(
      (global.fetch as jest.Mock).mock.calls.at(-1)![1].body,
    )
    const update = (id: string): Record<string, unknown> =>
      body.itemUpdates.find((u: { assetId: string }) => u.assetId === id)
    expect(update("a").clearTargetOverride).toBe(true)
    expect(update("b").clearTargetOverride).toBe(false)
    expect(update("b").effectiveTargetOverride).toBe(0.3)
  })

  it("shows the server's trades for a sum of cash being invested", async () => {
    const { result } = await renderWithExecution(
      balanced({
        mode: "INVEST_CASH",
        investmentAmount: 600,
        actionThreshold: 0,
        items: [
          held("a", 0.6, 5000, { deltaQuantity: 4, deltaValue: 400 }),
          held("b", 0.4, 4000, { deltaQuantity: 2, deltaValue: 200 }),
          makeCashItem({
            snapshotWeight: 0,
            effectiveTarget: 0,
            deltaValue: -600,
            deltaQuantity: -600,
          }),
        ],
      }),
    )

    expect(find(result.current.displayItems, "a").deltaQuantity).toBe(4)
    expect(result.current.cashSummary.cashForPurchases).toBe(600)
    expect(result.current.cashSummary.cashFromSales).toBe(0)
    expect(result.current.cashSummary.targetCash).toBe(400)
    expect(result.current.cashSummary.projectedCash).toBe(400)
    expect(result.current.cashSummary.netImpact).toBe(0)
  })

  it("shows what was booked once the execution is completed", async () => {
    const { result } = await renderWithExecution(
      balanced({
        status: "COMPLETED",
        items: [
          held("a", 0.5, 5000, {
            planTargetWeight: 0.9,
            locked: true,
            deltaQuantity: 7,
            deltaValue: 700,
          }),
          makeCashItem(),
        ],
      }),
    )

    expect(find(result.current.displayItems, "a").deltaQuantity).toBe(7)
  })
})
