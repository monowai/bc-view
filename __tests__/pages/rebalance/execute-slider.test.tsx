import React from "react"
import { render, screen, fireEvent } from "@testing-library/react"
import { ExecutionDto } from "types/rebalance"

const routerState: {
  isReady: boolean
  query: Record<string, string>
  push: jest.Mock
  replace: jest.Mock
  back: jest.Mock
} = {
  isReady: true,
  query: { adhoc: "1", portfolios: "p1", currency: "USD" },
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
}
jest.mock("next/router", () => ({
  useRouter: () => ({ ...routerState }),
}))

const makeExecution = (): ExecutionDto => ({
  id: "adhoc-exec-1",
  planId: null,
  planVersion: null,
  modelId: null,
  modelName: null,
  portfolioIds: ["p1"],
  snapshotTotalValue: 10000,
  snapshotCashValue: 1000,
  totalPortfolioValue: 10000,
  currency: "USD",
  status: "DRAFT",
  mode: "AD_HOC",
  items: [
    {
      id: "item-1",
      assetId: "asset-qual",
      assetCode: "QUAL",
      assetName: "Quality ETF",
      snapshotWeight: 0.5,
      snapshotValue: 5000,
      snapshotQuantity: 50,
      snapshotPrice: 100,
      priceCurrency: "USD",
      planTargetWeight: 0.5,
      effectiveTarget: 0.5,
      hasOverride: false,
      deltaValue: 0,
      deltaQuantity: 0,
      action: "HOLD",
      excluded: false,
      locked: false,
      sortOrder: 0,
      isCash: false,
    },
    {
      id: "item-2",
      assetId: "asset-excluded",
      assetCode: "EXCL",
      assetName: "Excluded Co",
      snapshotWeight: 0.2,
      snapshotValue: 2000,
      snapshotQuantity: 20,
      snapshotPrice: 100,
      priceCurrency: "USD",
      planTargetWeight: 0.2,
      effectiveTarget: 0.2,
      hasOverride: false,
      deltaValue: 0,
      deltaQuantity: 0,
      action: "HOLD",
      excluded: true,
      locked: false,
      sortOrder: 1,
      isCash: false,
    },
  ],
  cashSummary: {
    currentCash: 3000,
    cashFromSales: 0,
    cashForPurchases: 0,
    netImpact: 0,
    projectedCash: 3000,
    projectedMarketValue: 10000,
  },
  createdAt: "2025-01-01",
  updatedAt: "2025-01-01",
})

const executionState: {
  execution: ExecutionDto | null
  displayItems: unknown[]
  activeItems: unknown[]
  unpricedItems: unknown[]
  incomplete: boolean
  cashSummary: {
    currentMarketValue: number
    currentCash: number
    targetCash: number
    cashFromSales: number
    cashForPurchases: number
    netImpact: number
    projectedCash: number
  }
  brokers: unknown[]
  selectedBrokerId: string | undefined
  setSelectedBrokerId: jest.Mock
  states: {
    loading: boolean
    saving: boolean
    refreshing: boolean
    committing: boolean
    hasChanges: boolean
    error: string | null
  }
  handlers: Record<string, jest.Mock>
  createdExecutionId: string | null
} = {
  execution: null,
  displayItems: [],
  activeItems: [],
  unpricedItems: [],
  incomplete: false,
  cashSummary: {
    currentMarketValue: 0,
    currentCash: 0,
    targetCash: 0,
    cashFromSales: 0,
    cashForPurchases: 0,
    netImpact: 0,
    projectedCash: 0,
  },
  brokers: [],
  selectedBrokerId: undefined,
  setSelectedBrokerId: jest.fn(),
  states: {
    loading: false,
    saving: false,
    refreshing: false,
    committing: false,
    hasChanges: false,
    error: null,
  },
  handlers: {
    initialize: jest.fn(),
    save: jest.fn(),
    refresh: jest.fn(),
    commit: jest.fn(),
    targetChange: jest.fn(),
    excludeToggle: jest.fn(),
    setAllToCurrent: jest.fn(),
    setAllToTarget: jest.fn(),
    setAllToZero: jest.fn(),
    setAllToAdjusted: jest.fn(),
    setToCurrent: jest.fn(),
    setToTarget: jest.fn(),
    setError: jest.fn(),
  },
  createdExecutionId: null,
}
jest.mock("@components/features/rebalance/hooks/useRebalanceExecution", () => ({
  useRebalanceExecution: () => executionState,
}))

import ExecuteRebalancePage from "@pages/rebalance/execute"

// Build displayItems the way useRebalanceExecution would (adds isExcluded/isCash
// and the projected After-% fields). Non-cash rows here have zero delta, so
// projectedValue == snapshotValue and the total is just the portfolio value.
function displayItemsFor(execution: ExecutionDto): unknown[] {
  const total = execution.totalPortfolioValue
  return execution.items.map((item) => {
    const isCash = item.isCash ?? false
    const projectedValue = isCash
      ? execution.snapshotCashValue
      : item.snapshotValue + item.deltaValue
    return {
      ...item,
      effectiveTarget: item.effectiveTarget,
      // Baseline for the per-row reset + Trade column's delta-vs-original
      // label. These fixtures never mutate snapshotWeight after construction
      // — only `effectiveTarget` — so using it as the seeded "original" keeps
      // the vs-original delta numerically identical to the old vs-current
      // one in every test below, which is exactly the intended baseline for
      // a freshly-loaded, never-touched row.
      originalTarget: item.snapshotWeight,
      deltaValue: item.deltaValue,
      deltaQuantity: item.deltaQuantity,
      isExcluded: item.excluded,
      isCash,
      projectedValue,
      projectedWeight: item.excluded ? null : projectedValue / total,
    }
  })
}

describe("ExecuteRebalancePage — slider weight editing", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    routerState.query = { adhoc: "1", portfolios: "p1", currency: "USD" }
    const execution = makeExecution()
    executionState.execution = execution
    executionState.displayItems = displayItemsFor(execution)
    executionState.activeItems = executionState.displayItems
    executionState.cashSummary = {
      currentMarketValue: 0,
      currentCash: 0,
      targetCash: 0,
      cashFromSales: 0,
      cashForPurchases: 0,
      netImpact: 0,
      projectedCash: 0,
    }
  })

  it("renders the step toggle defaulting to 5% and sliders at 5% step", () => {
    render(<ExecuteRebalancePage />)

    const fiveButton = screen.getByRole("button", { name: "5%" })
    expect(fiveButton).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByRole("button", { name: "1%" })).toHaveAttribute(
      "aria-pressed",
      "false",
    )
    expect(screen.getByRole("button", { name: "0.01%" })).toHaveAttribute(
      "aria-pressed",
      "false",
    )

    // QUAL's target is 50% (unedited) — with no explicit anchor pinned yet,
    // the slider's +-10pp window is centered on that live target.
    const slider = screen.getByRole("slider", { name: "QUAL target weight" })
    expect(slider).toHaveAttribute("step", "5")
    expect(slider).toHaveAttribute("min", "40")
    expect(slider).toHaveAttribute("max", "60")
  })

  it("switching the step toggle updates the slider step attr and numeric input step attr", () => {
    render(<ExecuteRebalancePage />)

    fireEvent.click(screen.getByRole("button", { name: "0.01%" }))

    expect(screen.getByRole("button", { name: "0.01%" })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    expect(screen.getByRole("button", { name: "5%" })).toHaveAttribute(
      "aria-pressed",
      "false",
    )

    const slider = screen.getByRole("slider", { name: "QUAL target weight" })
    expect(slider).toHaveAttribute("step", "0.01")

    const numeric = screen.getByRole("spinbutton", {
      name: "QUAL target weight percent",
    })
    expect(numeric).toHaveAttribute("step", "0.01")
  })

  it("sits at the live target (50%) when no explicit anchor has been pinned yet", () => {
    render(<ExecuteRebalancePage />)

    // QUAL: snapshotWeight 0.5, effectiveTarget 0.5 — the slider's value is
    // now the ABSOLUTE target (not a delta from current weight).
    const slider = screen.getByRole("slider", { name: "QUAL target weight" })
    expect(slider).toHaveValue("50")
  })

  it("recenters the slider's +-10pp window on the live effectiveTarget after an external state update", () => {
    const { rerender } = render(<ExecuteRebalancePage />)

    // Simulate the parent state updating after a targetChange call: QUAL's
    // effectiveTarget moves to 0.54. No user gesture pinned an anchor, so
    // the window follows the new target automatically.
    executionState.displayItems = executionState.displayItems.map((item) => {
      const typed = item as { assetId: string; effectiveTarget: number }
      return typed.assetId === "asset-qual"
        ? { ...typed, effectiveTarget: 0.54 }
        : typed
    })
    executionState.activeItems = executionState.displayItems
    rerender(<ExecuteRebalancePage />)

    const slider = screen.getByRole("slider", { name: "QUAL target weight" })
    expect(slider).toHaveValue("54")
    expect(slider).toHaveAttribute("min", "44")
    expect(slider).toHaveAttribute("max", "64")
  })

  it("sliding to 55% (within the anchor's +-10pp window) calls targetChange with 0.55 directly", () => {
    render(<ExecuteRebalancePage />)

    // The slider now carries the ABSOLUTE target percent, not an offset —
    // no more "current + delta" arithmetic on the read side.
    const slider = screen.getByRole("slider", { name: "QUAL target weight" })
    fireEvent.change(slider, { target: { value: "55" } })

    expect(executionState.handlers.targetChange).toHaveBeenCalledWith(
      "asset-qual",
      0.55,
    )
  })

  it("snaps an off-step slider value to the nearest step before calling targetChange", () => {
    render(<ExecuteRebalancePage />)

    const slider = screen.getByRole("slider", { name: "QUAL target weight" })
    // Raw value 57 snaps to the nearest multiple of 5 -> 55.
    fireEvent.change(slider, { target: { value: "57" } })

    expect(executionState.handlers.targetChange).toHaveBeenCalledWith(
      "asset-qual",
      0.55,
    )
  })

  it("clamps the resulting target to 0 when the slider is dragged below 0%", () => {
    const execution = makeExecution()
    execution.items[0].snapshotWeight = 0.02
    execution.items[0].effectiveTarget = 0.02
    executionState.execution = execution
    executionState.displayItems = displayItemsFor(execution)
    executionState.activeItems = executionState.displayItems

    render(<ExecuteRebalancePage />)

    const slider = screen.getByRole("slider", { name: "QUAL target weight" })
    fireEvent.change(slider, { target: { value: "-10" } })

    expect(executionState.handlers.targetChange).toHaveBeenCalledWith(
      "asset-qual",
      0,
    )
  })

  it("re-anchors (no longer pins to an edge) when the numeric input's target is far from the current anchor", () => {
    const { rerender } = render(<ExecuteRebalancePage />)

    // QUAL current target is 50%; type a target 25pp above it (75%) — far
    // outside the ORIGINAL +-10pp window. Change 4 explicitly drops the old
    // edge-pinning behavior: the window re-anchors on 75 instead.
    const numeric = screen.getByRole("spinbutton", {
      name: "QUAL target weight percent",
    })
    fireEvent.change(numeric, { target: { value: "75" } })
    expect(executionState.handlers.targetChange).toHaveBeenCalledWith(
      "asset-qual",
      0.75,
    )

    // Simulate the parent state applying that change (the numeric input's
    // own re-anchor call already fired synchronously above, against the
    // page's real internal state).
    executionState.displayItems = executionState.displayItems.map((item) => {
      const typed = item as { assetId: string; effectiveTarget: number }
      return typed.assetId === "asset-qual"
        ? { ...typed, effectiveTarget: 0.75 }
        : typed
    })
    executionState.activeItems = executionState.displayItems
    rerender(<ExecuteRebalancePage />)

    const slider = screen.getByRole("slider", { name: "QUAL target weight" })
    expect(slider).toHaveValue("75")
    expect(slider).toHaveAttribute("min", "65")
    expect(slider).toHaveAttribute("max", "85")

    const numericAfter = screen.getByRole("spinbutton", {
      name: "QUAL target weight percent",
    })
    expect(numericAfter).toHaveValue(75)
  })

  it("renders a signed, color-coded delta-vs-original label in the Trade column", () => {
    const execution = makeExecution()
    // QUAL: +4pp vs its seeded original (snapshotWeight 0.5) -> green.
    execution.items[0].effectiveTarget = 0.54
    executionState.execution = execution
    executionState.displayItems = displayItemsFor(execution)
    executionState.activeItems = executionState.displayItems

    const { rerender } = render(<ExecuteRebalancePage />)

    expect(screen.getByText("+4.0")).toHaveClass("text-green-700")
    // Excluded row (EXCL) never shows a delta label — the Trade column
    // falls back to a plain dash for excluded rows.
    const exclRow = screen.getByText("EXCL").closest("tr")!
    expect(exclRow.textContent).toContain("-")
    expect(exclRow.textContent).not.toMatch(/[+-]\d/)

    // Sanity: negative delta renders red.
    executionState.displayItems = executionState.displayItems.map((item) => {
      const typed = item as { assetId: string; effectiveTarget: number }
      return typed.assetId === "asset-qual"
        ? { ...typed, effectiveTarget: 0.47 }
        : typed
    })
    executionState.activeItems = executionState.displayItems
    rerender(<ExecuteRebalancePage />)

    expect(screen.getByText("-3.0")).toHaveClass("text-red-600")
  })

  it("treats a float-noise effectiveTarget residual as exactly zero delta", () => {
    const execution = makeExecution()
    // Seeded effectiveTarget carries a 1e-9 float residual over
    // snapshotWeight (0.5) — far below any real edit — so the label, its
    // color, and the slider must all read "unchanged".
    execution.items[0].effectiveTarget = 0.5 + 1e-9
    executionState.execution = execution
    executionState.displayItems = displayItemsFor(execution)
    executionState.activeItems = executionState.displayItems

    render(<ExecuteRebalancePage />)

    expect(screen.getByText("0.0")).toHaveClass("text-gray-500")
    const slider = screen.getByRole("slider", { name: "QUAL target weight" })
    expect(slider).toHaveValue("50")
  })

  it("rounds a half-way delta up rather than truncating due to float representation", () => {
    const execution = makeExecution()
    // snapshotWeight 0.5 (50%, also the seeded original), effectiveTarget
    // 0.7415 (74.15%) -> a raw delta of 24.15pp, which (24.15).toFixed(1)
    // mis-rounds down to "24.1" because of how 24.15 is represented in
    // binary floating point.
    execution.items[0].effectiveTarget = 0.7415
    executionState.execution = execution
    executionState.displayItems = displayItemsFor(execution)
    executionState.activeItems = executionState.displayItems

    render(<ExecuteRebalancePage />)

    expect(screen.getByText("+24.2")).toHaveClass("text-green-700")
  })

  it("disables the slider on an excluded row, sitting at its own (unchanged) target", () => {
    render(<ExecuteRebalancePage />)

    // EXCL's target equals its current weight (20%) — excluded rows keep
    // their current weight regardless of any stale effectiveTarget.
    const slider = screen.getByRole("slider", { name: "EXCL target weight" })
    const numeric = screen.getByRole("spinbutton", {
      name: "EXCL target weight percent",
    })
    expect(slider).toBeDisabled()
    expect(slider).toHaveValue("20")
    expect(numeric).toBeDisabled()
  })

  it("keeps the numeric input free to accept arbitrary 0.01 precision regardless of step toggle", () => {
    render(<ExecuteRebalancePage />)

    fireEvent.click(screen.getByRole("button", { name: "5%" }))

    const numeric = screen.getByRole("spinbutton", {
      name: "QUAL target weight percent",
    })
    fireEvent.change(numeric, { target: { value: "12.34" } })

    expect(executionState.handlers.targetChange).toHaveBeenCalledWith(
      "asset-qual",
      0.1234,
    )
  })

  // --- After % column ---

  it("renders the After % column with projected weights, dash for excluded rows, and an included/excluded footer split (#1155)", () => {
    const execution: ExecutionDto = {
      ...makeExecution(),
      totalPortfolioValue: 10000,
      snapshotCashValue: 3000,
      items: [
        {
          id: "item-1",
          assetId: "asset-qual",
          assetCode: "QUAL",
          assetName: "Quality ETF",
          snapshotWeight: 0.5,
          snapshotValue: 5000,
          snapshotQuantity: 50,
          snapshotPrice: 100,
          priceCurrency: "USD",
          planTargetWeight: 0.5,
          effectiveTarget: 0.52,
          hasOverride: true,
          deltaValue: 200,
          deltaQuantity: 2,
          action: "BUY",
          excluded: false,
          locked: false,
          sortOrder: 0,
          isCash: false,
        },
        {
          id: "item-2",
          assetId: "asset-excluded",
          assetCode: "EXCL",
          assetName: "Excluded Co",
          snapshotWeight: 0.2,
          snapshotValue: 2000,
          snapshotQuantity: 20,
          snapshotPrice: 100,
          priceCurrency: "USD",
          planTargetWeight: 0.2,
          effectiveTarget: 0.2,
          hasOverride: false,
          deltaValue: 0,
          deltaQuantity: 0,
          action: "HOLD",
          excluded: true,
          locked: false,
          sortOrder: 1,
          isCash: false,
        },
        {
          id: "item-cash",
          assetId: "cash-usd",
          assetCode: "USD",
          assetName: "US Dollar",
          snapshotWeight: 0.3,
          snapshotValue: 3000,
          snapshotQuantity: 3000,
          snapshotPrice: 1,
          priceCurrency: "USD",
          planTargetWeight: 0.3,
          effectiveTarget: 0.3,
          hasOverride: false,
          deltaValue: 0,
          deltaQuantity: 0,
          action: "HOLD",
          excluded: false,
          locked: false,
          sortOrder: 2,
          isCash: true,
        },
      ],
    }
    executionState.execution = execution
    executionState.displayItems = displayItemsFor(execution)
    executionState.activeItems = executionState.displayItems

    const { container } = render(<ExecuteRebalancePage />)

    const headerCells = Array.from(container.querySelectorAll("thead th"))
    const afterIdx = headerCells.findIndex(
      (th) => th.textContent?.trim() === "After %",
    )
    expect(afterIdx).toBeGreaterThan(-1)

    const bodyRows = Array.from(container.querySelectorAll("tbody tr"))
    const afterValues = bodyRows.map((row) =>
      row.children[afterIdx]?.textContent?.trim(),
    )
    // QUAL: 5200/10000, EXCL: excluded -> dash, cash: 3000/10000
    expect(afterValues).toEqual(["52.00%", "—", "30.00%"])

    // #1155: the footer no longer reports a self-referential 100% that
    // silently drops EXCL's value out of the picture — it splits the total
    // into "included" (QUAL + cash, valued against the whole pie) and an
    // explicit "excluded" call-out for EXCL's own (unchanged) value. This
    // fixture's QUAL row carries a nonzero deltaValue (200) that the mock's
    // cash figure doesn't offset, so the "pie" here (10,200) runs slightly
    // above totalPortfolioValue (10,000) — that's a quirk of this
    // characterization fixture, not the component under test.
    const footerRow = container.querySelector("tfoot tr")!
    expect(footerRow.children[afterIdx]?.textContent?.trim()).toBe(
      "80.4%+19.6% excluded",
    )
  })

  it("shows the funded-by-deposit footnote when projected cash is negative", () => {
    executionState.cashSummary.projectedCash = -500

    render(<ExecuteRebalancePage />)

    expect(
      screen.getByText(/Assumes required cash is funded/i),
    ).toBeInTheDocument()
  })

  it("hides the funded-by-deposit footnote when projected cash is non-negative", () => {
    executionState.cashSummary.projectedCash = 100

    render(<ExecuteRebalancePage />)

    expect(
      screen.queryByText(/Assumes required cash is funded/i),
    ).not.toBeInTheDocument()
  })
})
