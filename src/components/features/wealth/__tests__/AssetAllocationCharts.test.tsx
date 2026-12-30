import React from "react"
import { render, screen, fireEvent, RenderResult } from "@testing-library/react"
import "@testing-library/jest-dom"
import AssetAllocationCharts from "../AssetAllocationCharts"
import { USD, makeContract, makeGroupTotal } from "@test-fixtures/beancounter"
import { GroupBy } from "@components/features/holdings/GroupByOptions"
import { WealthSummary } from "@lib/wealth/liquidityGroups"
import type { HoldingContract, LeftOut, Total } from "types/beancounter"

// Deterministic group-by default; avoid persisted localStorage state.
jest.mock("@lib/storage/localState", () => ({
  getLocalValue: (_key: string, fallback: unknown) => fallback,
  setLocalValue: jest.fn(),
}))

function makeSummary(overrides: Partial<WealthSummary> = {}): WealthSummary {
  return {
    totalValue: 100_000,
    totalGainOnDay: 0,
    flowsOnDay: 0,
    flowsInOnDay: 0,
    flowsOutOnDay: 0,
    portfolioCount: 1,
    healthcareReserve: 0,
    standaloneCompositeValue: 0,
    classificationBreakdown: [],
    portfolioBreakdown: [{ code: "P1", name: "P1", value: 100_000 }],
    ...overrides,
  } as WealthSummary
}

// Build a holdings contract with `count` distinct asset positions, each worth
// a descending market value so the resulting allocation list is stable-ordered.
function makeHoldings(count: number): HoldingContract {
  const positions: Record<string, unknown> = {}
  for (let i = 0; i < count; i++) {
    const code = `AST${String(i).padStart(2, "0")}`
    positions[code] = {
      asset: {
        code,
        name: `Asset ${i}`,
        market: { code: "NASDAQ" },
        assetCategory: { id: "EQUITY", name: "Equity" },
      },
      quantityValues: { total: 1 },
      moneyValues: {
        // Worth other than it: only the display currency may be charted.
        BASE: { currency: { code: "NZD" }, marketValue: 1, gainOnDay: 0 },
        PORTFOLIO: {
          currency: { code: "USD" },
          marketValue: (count - i) * 1000,
          gainOnDay: 0,
          irr: 0,
        },
      },
    }
  }
  return { positions } as unknown as HoldingContract
}

/** What svc-position says the holdings of each market come to. */
const byMarket = (markets: Record<string, Partial<Total>>): HoldingContract =>
  makeContract([], {
    groupBy: GroupBy.MARKET,
    groups: Object.fromEntries(
      Object.entries(markets).map(([market, total]) => [
        market,
        makeGroupTotal(total),
      ]),
    ),
  })

function renderCharts(
  holdings: HoldingContract | undefined,
  summary: Partial<WealthSummary> = {},
  isLoading = false,
): RenderResult {
  return render(
    <AssetAllocationCharts
      summary={makeSummary(summary)}
      holdings={holdings}
      isLoading={isLoading}
      displayCurrency={USD}
      collapsed={false}
      onToggle={() => {}}
    />,
  )
}

void React

describe("AssetAllocationCharts — asset view always lists", () => {
  it("renders the asset view as a list (never a pie), even for 10 or fewer", () => {
    // Default grouping is "asset"; the asset view must always read as a list.
    const { container } = renderCharts(makeHoldings(8))
    expect(container.querySelector(".recharts-responsive-container")).toBeNull()
    expect(screen.getByText("Asset 0")).toBeInTheDocument()
    expect(screen.getByText("Asset 7")).toBeInTheDocument()
    // A single page of ≤10 assets shows no pagination chrome.
    expect(screen.queryByRole("button", { name: /Next/i })).toBeNull()
    expect(screen.queryByText(/of 8/)).toBeNull()
  })

  it("loads until the holdings are in, and never says that there are none", () => {
    renderCharts(undefined, {}, true)
    expect(screen.getByText("Loading...")).toBeInTheDocument()
    expect(screen.queryByText(/No allocation data/)).not.toBeInTheDocument()
  })

  it("paginates the asset list after 10 assets", () => {
    const { container } = renderCharts(makeHoldings(15))
    expect(container.querySelector(".recharts-responsive-container")).toBeNull()
    // First page: assets 0..9 (descending value), asset 10 not yet shown.
    expect(screen.getByText("Asset 0")).toBeInTheDocument()
    expect(screen.getByText("Asset 9")).toBeInTheDocument()
    expect(screen.queryByText("Asset 10")).toBeNull()
    expect(screen.getByText(/1–10 of 15/)).toBeInTheDocument()
    // asset 0 = (15 - 0) * 1000 = 15,000; symbol + amount share one span.
    expect(screen.getByText("15,000").parentElement).toHaveTextContent(
      /^\$15,000$/,
    )
  })

  it("pages to the remaining assets via Next", () => {
    renderCharts(makeHoldings(15))
    fireEvent.click(screen.getByRole("button", { name: /Next/i }))
    expect(screen.getByText("Asset 10")).toBeInTheDocument()
    expect(screen.getByText("Asset 14")).toBeInTheDocument()
    expect(screen.queryByText("Asset 0")).toBeNull()
    expect(screen.getByText(/11–15 of 15/)).toBeInTheDocument()
  })
})

describe("AssetAllocationCharts — beside the net worth", () => {
  it("names the accounts that count there and are in no portfolio", () => {
    renderCharts(makeHoldings(2), { standaloneCompositeValue: 30_000 })
    expect(screen.getByText(/^Not in the charts/)).toHaveTextContent(
      "Not in the charts: $30,000 in accounts outside your portfolios",
    )
  })

  it("says nothing of them when there are none", () => {
    renderCharts(makeHoldings(2))
    expect(screen.queryByText(/^Not in the charts/)).not.toBeInTheDocument()
  })

  it("has no row for what is sold", () => {
    const holdings = makeHoldings(2)
    holdings.positions.AST01.moneyValues.PORTFOLIO.marketValue = 0
    renderCharts(holdings)
    expect(screen.getByText("Asset 0")).toBeInTheDocument()
    expect(screen.queryByText("Asset 1")).not.toBeInTheDocument()
  })
})

describe("AssetAllocationCharts — non-asset groupings keep the pie", () => {
  it("renders a pie for a short non-asset grouping (≤10 slices)", () => {
    const { container } = renderCharts({
      ...byMarket({ NASDAQ: { marketValue: 36_000 } }),
      positions: makeHoldings(8).positions,
    })
    fireEvent.click(screen.getByRole("button", { name: "Market" }))
    expect(
      container.querySelector(".recharts-responsive-container"),
    ).toBeInTheDocument()
    // The per-asset list rows are gone under a non-asset grouping.
    expect(screen.queryByText("Asset 0")).toBeNull()
    expect(screen.queryByRole("button", { name: /Next/i })).toBeNull()
  })

  it("names a group below zero instead of drawing it", () => {
    renderCharts(
      byMarket({ NASDAQ: { marketValue: 2_000 }, CASH: { marketValue: -500 } }),
    )
    fireEvent.click(screen.getByRole("button", { name: "Market" }))
    expect(
      screen.getByText("Below zero, so not drawn: CASH"),
    ).toBeInTheDocument()
  })

  it("gives an overdraft no width in the liquidity bar, and lists its share", () => {
    const { container } = renderCharts(makeHoldings(1), {
      classificationBreakdown: [
        { classification: "Investment", value: 1100, percentage: 110 },
        { classification: "Cash", value: -100, percentage: -10 },
      ],
    })
    expect(container.querySelector('[title^="Investment"]')).toHaveStyle({
      width: "110%",
    })
    expect(container.querySelector('[title^="Cash"]')).toHaveStyle({
      width: "0%",
    })
    expect(screen.getByText("-10.0%")).toBeInTheDocument()
  })

  it("says what the shares by liquidity leave out too", () => {
    renderCharts(makeHoldings(1), {
      leftOut: [
        { assetId: "a", code: "ACME", name: "Acme", reason: "NO_PRICE" },
      ],
    })
    expect(
      screen.getByRole("heading", { name: "By Liquidity without Acme" }),
    ).toBeInTheDocument()
  })

  it("names a holding without a value instead of drawing it, and dashes its row", () => {
    const holdings = makeHoldings(3)
    const { moneyValues } = holdings.positions.AST01
    moneyValues.PORTFOLIO.marketValue = null
    const { container } = renderCharts(holdings)
    expect(container).not.toHaveTextContent("NaN")
    expect(container).not.toHaveTextContent("$–")
    expect(screen.getAllByText("–").length).toBeGreaterThan(0)
    expect(screen.getByText("without Asset 1")).toBeInTheDocument()
    // The two others, 3,000 and 1,000, share the known part.
    expect(screen.getByText("75.0%")).toBeInTheDocument()
  })
})

describe("AssetAllocationCharts with an overdrawn account that has no exchange rate", () => {
  it("lists what is known without shares, and says why there is no chart", () => {
    const account: LeftOut = {
      assetId: "NZD",
      code: "NZD",
      name: "NZD account",
      reason: "NO_RATE",
      debt: true,
    }
    const { container } = renderCharts(
      byMarket({
        NASDAQ: { marketValue: 2_000 },
        CASH: { marketValue: null, leftOut: [account] },
      }),
    )
    fireEvent.click(screen.getByRole("button", { name: "Market" }))
    expect(
      screen.getByRole("heading", {
        name: "By Market No total: overdrawn NZD account has no exchange rate",
      }),
    ).toBeInTheDocument()
    expect(container.querySelector(".recharts-responsive-container")).toBeNull()
    expect(screen.getByText("2,000")).toBeInTheDocument()
    // The share of each, and the value of the account.
    expect(screen.getAllByText("–")).toHaveLength(3)
  })
})
