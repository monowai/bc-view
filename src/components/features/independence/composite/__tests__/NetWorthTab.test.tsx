import React from "react"
import { act, render, screen, fireEvent } from "@testing-library/react"
import "@testing-library/jest-dom"
import type { Portfolio } from "types/beancounter"
import type { IndependencePlan } from "types/independence"
import type { WealthSummary } from "@lib/wealth/liquidityGroups"
import type { UseNetWorthDataResult } from "@components/features/wealth/useNetWorthData"
import { makeNetWorth } from "@test-fixtures/beancounter"

// ── The active independence plan (journey) ───────────────────────────────────

const mockUpdate = jest.fn().mockResolvedValue({})

function makePlan(overrides: Partial<IndependencePlan> = {}): IndependencePlan {
  return {
    id: "jrn-1",
    ownerId: "owner-1",
    name: "With Property",
    isPrimary: true,
    createdDate: "2026-01-01",
    updatedDate: "2026-01-01",
    ...overrides,
  }
}

let mockActivePlan: IndependencePlan | undefined = makePlan()

jest.mock("@hooks/useIndependencePlans", () => ({
  useActiveIndependencePlan: () => ({
    plans: mockActivePlan ? [mockActivePlan] : [],
    activePlan: mockActivePlan,
    activePlanId: mockActivePlan?.id,
    setActivePlan: jest.fn(),
    update: mockUpdate,
    isLoading: false,
    isSettled: true,
  }),
}))

// ── Net-worth data ───────────────────────────────────────────────────────────

const mockPortfolio1: Portfolio = {
  id: "pf-1",
  code: "ALPHA",
  name: "Alpha Portfolio",
  base: { id: "usd", code: "USD", symbol: "$", name: "US Dollar" },
  currency: { id: "usd", code: "USD", symbol: "$", name: "US Dollar" },
  marketValue: 100000,
  irr: 0.05,
} as unknown as Portfolio

const mockPortfolio2: Portfolio = {
  id: "pf-2",
  code: "BETA",
  name: "Beta Portfolio",
  base: { id: "usd", code: "USD", symbol: "$", name: "US Dollar" },
  currency: { id: "usd", code: "USD", symbol: "$", name: "US Dollar" },
  marketValue: 50000,
  irr: 0.03,
} as unknown as Portfolio

const defaultNetWorthData: UseNetWorthDataResult = {
  portfolios: [mockPortfolio1, mockPortfolio2],
  holdingsData: undefined,
  currencies: [{ code: "USD", symbol: "$", name: "US Dollar" }],
  displayCurrency: { code: "USD", symbol: "$", name: "US Dollar" },
  setDisplayCurrency: jest.fn(),
  fxRates: { USD: 1 },
  fxReady: true,
  isLoading: false,
}

let mockNetWorthData: UseNetWorthDataResult = { ...defaultNetWorthData }

// Spy so tests can assert which excluded ids scope the holdings fetch
const mockUseNetWorthData = jest.fn()

jest.mock("@components/features/wealth/useNetWorthData", () => ({
  useNetWorthData: (...args: unknown[]) => mockUseNetWorthData(...args),
}))

// ── useNetWorth — the server-computed headline ──────────────────────────────

const mockUseNetWorth = jest.fn()

jest.mock("@components/features/wealth/useNetWorth", () => ({
  useNetWorth: (...args: unknown[]) => mockUseNetWorth(...args),
}))

// ── Wealth display components — stub so tests don't need full dep tree ───────

jest.mock("@components/features/wealth/AssetAllocationCharts", () => ({
  __esModule: true,
  default: ({ summary }: { summary: WealthSummary }) => (
    <div data-testid="asset-allocation-charts">
      <span data-testid="total-value">{summary.totalValue}</span>
      <span data-testid="gain-on-day">{summary.totalGainOnDay}</span>
      <span data-testid="healthcare-reserve">{summary.healthcareReserve}</span>
    </div>
  ),
}))

jest.mock("@components/features/wealth/PortfolioDetailsTable", () => ({
  __esModule: true,
  default: () => <div data-testid="portfolio-details-table" />,
}))

jest.mock("@components/ui/Spinner", () => ({
  __esModule: true,
  default: ({ label }: { label?: string }) => (
    <div data-testid="spinner">{label}</div>
  ),
}))

// ── Helpers ──────────────────────────────────────────────────────────────────

import NetWorthTab from "../tabs/NetWorthTab"

const keep = (code: string): HTMLElement =>
  screen.getByRole("radio", { name: `Keep ${code}` })
const sell = (code: string): HTMLElement =>
  screen.getByRole("radio", { name: `Sell ${code}` })
const exclude = (code: string): HTMLElement =>
  screen.getByRole("radio", { name: `Exclude ${code}` })

/** The single request body the component PATCHed onto the active plan. */
function lastUpdateBody(): Record<string, unknown> {
  const call = mockUpdate.mock.calls[mockUpdate.mock.calls.length - 1]
  return call[1] as Record<string, unknown>
}

/** Typed fields save on a trailing edge — let the debounce window elapse. */
function flushDebouncedSave(): void {
  act(() => {
    jest.advanceTimersByTime(1000)
  })
}

describe("NetWorthTab", () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
    mockUpdate.mockResolvedValue({})
    mockActivePlan = makePlan()
    mockNetWorthData = {
      ...defaultNetWorthData,
      portfolios: [mockPortfolio1, mockPortfolio2],
    }
    mockUseNetWorthData.mockImplementation(() => mockNetWorthData)
    mockUseNetWorth.mockImplementation(() => ({
      netWorth: makeNetWorth(),
      isLoading: false,
    }))
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  describe("rendering", () => {
    it("renders the per-portfolio treatment editor as the primary content", () => {
      render(<NetWorthTab />)
      expect(
        screen.getByText(/How each portfolio counts in this plan/),
      ).toBeInTheDocument()
    })

    it("names what a portfolio's value does not count", () => {
      mockNetWorthData = {
        ...defaultNetWorthData,
        portfolios: [
          {
            ...mockPortfolio1,
            leftOut: [
              {
                assetId: "acme",
                code: "ACME",
                name: "Acme",
                reason: "NO_PRICE",
              },
            ],
          },
          mockPortfolio2,
        ],
      }
      render(<NetWorthTab />)
      expect(screen.getByText("without Acme")).toBeInTheDocument()
    })

    it("names the plan whose wealth definition is being edited", () => {
      mockActivePlan = makePlan({ name: "No Property" })
      render(<NetWorthTab />)
      expect(screen.getByText(/Wealth for No Property/)).toBeInTheDocument()
    })

    it("renders a spinner while data is loading and hides the editor", () => {
      mockNetWorthData = { ...defaultNetWorthData, isLoading: true }
      render(<NetWorthTab />)
      expect(screen.getByTestId("spinner")).toBeInTheDocument()
      expect(
        screen.queryByText(/How each portfolio counts in this plan/),
      ).not.toBeInTheDocument()
    })

    it("offers keep / sell / exclude for every portfolio", () => {
      render(<NetWorthTab />)
      for (const code of ["ALPHA", "BETA"]) {
        expect(keep(code)).toBeInTheDocument()
        expect(sell(code)).toBeInTheDocument()
        expect(exclude(code)).toBeInTheDocument()
      }
    })
  })

  describe("reading the plan's wealth definition", () => {
    it("a portfolio in neither array reads as Keep", () => {
      render(<NetWorthTab />)
      expect(keep("ALPHA")).toHaveAttribute("aria-checked", "true")
      expect(sell("ALPHA")).toHaveAttribute("aria-checked", "false")
      expect(exclude("ALPHA")).toHaveAttribute("aria-checked", "false")
    })

    it("a portfolio in excludedPortfolioIds reads as Exclude, not Sell", () => {
      mockActivePlan = makePlan({
        excludedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      render(<NetWorthTab />)
      expect(exclude("ALPHA")).toHaveAttribute("aria-checked", "true")
      expect(sell("ALPHA")).toHaveAttribute("aria-checked", "false")
      expect(keep("BETA")).toHaveAttribute("aria-checked", "true")
    })

    it("a portfolio in liquidatedPortfolioIds reads as Sell, not Exclude", () => {
      mockActivePlan = makePlan({
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      render(<NetWorthTab />)
      expect(sell("ALPHA")).toHaveAttribute("aria-checked", "true")
      expect(exclude("ALPHA")).toHaveAttribute("aria-checked", "false")
    })

    it("explains a sold portfolio differently from an ignored one", () => {
      mockActivePlan = makePlan({
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
        excludedPortfolioIds: JSON.stringify(["pf-2"]),
      })
      render(<NetWorthTab />)
      expect(
        screen.getByText(/Sold at the start of this plan/),
      ).toBeInTheDocument()
      expect(
        screen.getByText(/Not part of this plan's wealth at all/),
      ).toBeInTheDocument()
    })
  })

  describe("writing the plan's wealth definition", () => {
    it("Exclude writes the id to excludedPortfolioIds on the active plan", () => {
      render(<NetWorthTab />)
      fireEvent.click(exclude("ALPHA"))
      expect(mockUpdate).toHaveBeenCalledWith("jrn-1", {
        excludedPortfolioIds: JSON.stringify(["pf-1"]),
        liquidatedPortfolioIds: JSON.stringify([]),
      })
    })

    it("Sell writes the id to liquidatedPortfolioIds on the active plan", () => {
      render(<NetWorthTab />)
      fireEvent.click(sell("ALPHA"))
      expect(mockUpdate).toHaveBeenCalledWith("jrn-1", {
        excludedPortfolioIds: JSON.stringify([]),
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
      })
    })

    it("moving Exclude -> Sell leaves excludedPortfolioIds clean", () => {
      mockActivePlan = makePlan({
        excludedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      render(<NetWorthTab />)
      fireEvent.click(sell("ALPHA"))
      expect(lastUpdateBody()).toEqual({
        excludedPortfolioIds: JSON.stringify([]),
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
      })
    })

    it("moving Sell -> Exclude leaves liquidatedPortfolioIds clean", () => {
      mockActivePlan = makePlan({
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      render(<NetWorthTab />)
      fireEvent.click(exclude("ALPHA"))
      expect(lastUpdateBody()).toEqual({
        excludedPortfolioIds: JSON.stringify(["pf-1"]),
        liquidatedPortfolioIds: JSON.stringify([]),
      })
    })

    it("Keep removes the id from both arrays", () => {
      mockActivePlan = makePlan({
        liquidatedPortfolioIds: JSON.stringify(["pf-1", "pf-2"]),
      })
      render(<NetWorthTab />)
      fireEvent.click(keep("ALPHA"))
      expect(lastUpdateBody()).toEqual({
        excludedPortfolioIds: JSON.stringify([]),
        liquidatedPortfolioIds: JSON.stringify(["pf-2"]),
      })
    })

    it("a second exclusion preserves the first, and the other array stays empty", () => {
      mockActivePlan = makePlan({
        excludedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      render(<NetWorthTab />)
      fireEvent.click(exclude("BETA"))
      expect(lastUpdateBody()).toEqual({
        excludedPortfolioIds: JSON.stringify(["pf-1", "pf-2"]),
        liquidatedPortfolioIds: JSON.stringify([]),
      })
    })

    it("selling one portfolio while another stays excluded keeps them apart", () => {
      mockActivePlan = makePlan({
        excludedPortfolioIds: JSON.stringify(["pf-2"]),
      })
      render(<NetWorthTab />)
      fireEvent.click(sell("ALPHA"))
      expect(lastUpdateBody()).toEqual({
        excludedPortfolioIds: JSON.stringify(["pf-2"]),
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
      })
    })

    it("re-picking the state a portfolio is already in saves nothing", () => {
      render(<NetWorthTab />)
      fireEvent.click(keep("ALPHA"))
      expect(mockUpdate).not.toHaveBeenCalled()
    })

    it("surfaces a rejected save instead of swallowing it", async () => {
      mockUpdate.mockRejectedValue(new Error("Plan is read-only"))
      render(<NetWorthTab />)
      fireEvent.click(exclude("ALPHA"))
      expect(await screen.findByText("Plan is read-only")).toBeInTheDocument()
    })
  })

  describe("liquidation costs", () => {
    it("is hidden when nothing is being sold", () => {
      mockActivePlan = makePlan({
        excludedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      render(<NetWorthTab />)
      expect(screen.queryByLabelText("Sale costs")).not.toBeInTheDocument()
    })

    it("appears once a portfolio is being sold", () => {
      mockActivePlan = makePlan({
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      render(<NetWorthTab />)
      expect(screen.getByLabelText("Sale costs")).toBeInTheDocument()
    })

    it("shows the stored fraction as a percentage", () => {
      mockActivePlan = makePlan({
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
        liquidationCostsPercent: 0.05,
      })
      render(<NetWorthTab />)
      expect(screen.getByLabelText("Sale costs")).toHaveValue(5)
    })

    it("saves a typed percentage back as a fraction", () => {
      mockActivePlan = makePlan({
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      render(<NetWorthTab />)
      fireEvent.change(screen.getByLabelText("Sale costs"), {
        target: { value: "4" },
      })
      flushDebouncedSave()
      expect(mockUpdate).toHaveBeenCalledWith("jrn-1", {
        liquidationCostsPercent: 0.04,
      })
    })

    it("saves once for a burst of keystrokes, carrying the last one", () => {
      // Typing "12" used to PATCH 1 and then 12, both fire-and-forget: the
      // last *response* won, so the stored fraction could disagree with the
      // box the user is looking at.
      mockActivePlan = makePlan({
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      render(<NetWorthTab />)
      const input = screen.getByLabelText("Sale costs")
      fireEvent.change(input, { target: { value: "1" } })
      fireEvent.change(input, { target: { value: "12" } })
      fireEvent.change(input, { target: { value: "12.5" } })
      expect(mockUpdate).not.toHaveBeenCalled()

      flushDebouncedSave()

      expect(mockUpdate).toHaveBeenCalledTimes(1)
      expect(mockUpdate).toHaveBeenCalledWith("jrn-1", {
        liquidationCostsPercent: 0.125,
      })
    })

    it("calls off a queued save when the box is cleared", () => {
      mockActivePlan = makePlan({
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      render(<NetWorthTab />)
      const input = screen.getByLabelText("Sale costs")
      fireEvent.change(input, { target: { value: "4" } })
      fireEvent.change(input, { target: { value: "" } })

      flushDebouncedSave()

      expect(mockUpdate).not.toHaveBeenCalled()
    })

    it("calls off a queued save when the value turns invalid", () => {
      mockActivePlan = makePlan({
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      render(<NetWorthTab />)
      const input = screen.getByLabelText("Sale costs")
      fireEvent.change(input, { target: { value: "4" } })
      fireEvent.change(input, { target: { value: "400" } })

      flushDebouncedSave()

      expect(mockUpdate).not.toHaveBeenCalled()
    })

    it("does not land a queued save on the plan the user just switched to", () => {
      mockActivePlan = makePlan({
        id: "jrn-1",
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      const { rerender } = render(<NetWorthTab />)
      fireEvent.change(screen.getByLabelText("Sale costs"), {
        target: { value: "9" },
      })

      mockActivePlan = makePlan({
        id: "jrn-2",
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
        liquidationCostsPercent: 0.02,
      })
      rerender(<NetWorthTab />)
      flushDebouncedSave()

      expect(mockUpdate).not.toHaveBeenCalled()
    })

    it("rejects 100% or more without saving", () => {
      mockActivePlan = makePlan({
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      render(<NetWorthTab />)
      fireEvent.change(screen.getByLabelText("Sale costs"), {
        target: { value: "120" },
      })
      expect(
        screen.getByText(/Sale costs must be at least 0% and under 100%/),
      ).toBeInTheDocument()
      expect(mockUpdate).not.toHaveBeenCalled()
    })

    it("rejects a negative percentage without saving", () => {
      mockActivePlan = makePlan({
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      render(<NetWorthTab />)
      fireEvent.change(screen.getByLabelText("Sale costs"), {
        target: { value: "-1" },
      })
      expect(
        screen.getByText(/Sale costs must be at least 0% and under 100%/),
      ).toBeInTheDocument()
      expect(mockUpdate).not.toHaveBeenCalled()
    })

    it("surfaces the backend's rejection of an out-of-range fraction", async () => {
      mockActivePlan = makePlan({
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      mockUpdate.mockRejectedValue(
        new Error("liquidationCostsPercent must be between 0 and 1"),
      )
      render(<NetWorthTab />)
      fireEvent.change(screen.getByLabelText("Sale costs"), {
        target: { value: "7" },
      })
      flushDebouncedSave()
      expect(
        await screen.findByText(
          "liquidationCostsPercent must be between 0 and 1",
        ),
      ).toBeInTheDocument()
    })
  })

  describe("holdings breakdown scoping", () => {
    it("drops excluded portfolios from the aggregated-holdings fetch", () => {
      mockActivePlan = makePlan({
        excludedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      render(<NetWorthTab />)
      // useNetWorthData derives ids=<all minus these> for
      // /api/holdings/aggregated — see its own tests.
      expect(mockUseNetWorthData).toHaveBeenCalledWith(["pf-1"])
    })

    it("keeps liquidated portfolios in the aggregated-holdings fetch", () => {
      // Liquidated is still the user's money, as cash — dropping it from ids=
      // would make the charts disagree with the headline.
      mockActivePlan = makePlan({
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      render(<NetWorthTab />)
      expect(mockUseNetWorthData).toHaveBeenCalledWith([])
    })

    it("drops only the excluded one when a plan both sells and excludes", () => {
      mockActivePlan = makePlan({
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
        excludedPortfolioIds: JSON.stringify(["pf-2"]),
      })
      render(<NetWorthTab />)
      expect(mockUseNetWorthData).toHaveBeenCalledWith(["pf-2"])
    })

    it("passes no exclusions when the plan has none", () => {
      render(<NetWorthTab />)
      expect(mockUseNetWorthData).toHaveBeenCalledWith([])
    })
  })

  describe("net worth headline", () => {
    it("renders the headline from the net-worth endpoint", () => {
      mockUseNetWorth.mockImplementation(() => ({
        netWorth: makeNetWorth({
          totalValue: 123456,
          gainOnDay: 789,
          healthcareReserve: 4321,
        }),
        isLoading: false,
      }))
      render(<NetWorthTab />)
      expect(screen.getByTestId("total-value")).toHaveTextContent("123456")
      expect(screen.getByTestId("gain-on-day")).toHaveTextContent("789")
      expect(screen.getByTestId("healthcare-reserve")).toHaveTextContent("4321")
    })

    it("asks svc-position in the display currency, scoped by the plan's exclusions", () => {
      mockActivePlan = makePlan({
        excludedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      render(<NetWorthTab />)
      expect(mockUseNetWorth).toHaveBeenCalledWith(
        defaultNetWorthData.displayCurrency,
        ["pf-1"],
        [mockPortfolio1, mockPortfolio2],
      )
    })

    it("keeps liquidated portfolios in the net-worth request", () => {
      mockActivePlan = makePlan({
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      render(<NetWorthTab />)
      expect(mockUseNetWorth).toHaveBeenCalledWith(
        defaultNetWorthData.displayCurrency,
        [],
        [mockPortfolio1, mockPortfolio2],
      )
    })

    it("renders a spinner while the net worth is still loading", () => {
      mockUseNetWorth.mockImplementation(() => ({
        netWorth: undefined,
        isLoading: true,
      }))
      render(<NetWorthTab />)
      expect(screen.getByTestId("spinner")).toBeInTheDocument()
      expect(
        screen.queryByTestId("asset-allocation-charts"),
      ).not.toBeInTheDocument()
    })

    it("shows an error state when the net-worth request fails", () => {
      // SWR leaves data undefined and isLoading false on failure — that must
      // surface as an error, never as a silent zero headline.
      mockUseNetWorth.mockImplementation(() => ({
        netWorth: undefined,
        isLoading: false,
        error: new Error("svc-position unavailable"),
      }))
      render(<NetWorthTab />)
      expect(screen.getByRole("alert")).toHaveTextContent(
        "svc-position unavailable",
      )
      expect(screen.queryByTestId("total-value")).not.toBeInTheDocument()
    })
  })

  describe("switching plan", () => {
    it("shows the newly selected plan's wealth definition", () => {
      mockActivePlan = makePlan({
        id: "jrn-1",
        name: "With Property",
        liquidatedPortfolioIds: JSON.stringify([]),
      })
      const { rerender } = render(<NetWorthTab />)
      expect(keep("ALPHA")).toHaveAttribute("aria-checked", "true")

      mockActivePlan = makePlan({
        id: "jrn-2",
        name: "No Property",
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
        liquidationCostsPercent: 0.03,
      })
      rerender(<NetWorthTab />)

      expect(screen.getByText(/Wealth for No Property/)).toBeInTheDocument()
      expect(sell("ALPHA")).toHaveAttribute("aria-checked", "true")
      expect(keep("ALPHA")).toHaveAttribute("aria-checked", "false")
      expect(screen.getByLabelText("Sale costs")).toHaveValue(3)
    })

    it("re-seeds sale costs from the new plan rather than keeping a typed value", () => {
      mockActivePlan = makePlan({
        id: "jrn-1",
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
        liquidationCostsPercent: 0.05,
      })
      const { rerender } = render(<NetWorthTab />)
      fireEvent.change(screen.getByLabelText("Sale costs"), {
        target: { value: "9" },
      })
      expect(screen.getByLabelText("Sale costs")).toHaveValue(9)

      mockActivePlan = makePlan({
        id: "jrn-2",
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
        liquidationCostsPercent: 0.02,
      })
      rerender(<NetWorthTab />)
      expect(screen.getByLabelText("Sale costs")).toHaveValue(2)
    })

    it("writes go to the plan now selected", () => {
      mockActivePlan = makePlan({ id: "jrn-1" })
      const { rerender } = render(<NetWorthTab />)
      mockActivePlan = makePlan({ id: "jrn-2" })
      rerender(<NetWorthTab />)
      fireEvent.click(exclude("ALPHA"))
      expect(mockUpdate).toHaveBeenCalledWith("jrn-2", {
        excludedPortfolioIds: JSON.stringify(["pf-1"]),
        liquidatedPortfolioIds: JSON.stringify([]),
      })
    })
  })

  describe("manual assets editor", () => {
    it("does NOT show the manual assets editor when portfolios have balances", () => {
      render(<NetWorthTab />)
      expect(screen.queryByText(/Estimated Assets/)).not.toBeInTheDocument()
    })

    it("shows the manual assets editor when no portfolios have balances", () => {
      mockNetWorthData = {
        ...defaultNetWorthData,
        portfolios: [
          { ...mockPortfolio1, marketValue: 0 },
          { ...mockPortfolio2, marketValue: 0 },
        ],
      }
      render(<NetWorthTab />)
      expect(screen.getByText(/Estimated Assets/)).toBeInTheDocument()
    })

    it("shows the manual assets editor when the portfolio list is empty", () => {
      mockNetWorthData = { ...defaultNetWorthData, portfolios: [] }
      render(<NetWorthTab />)
      expect(screen.getByText(/Estimated Assets/)).toBeInTheDocument()
    })

    it("writes manualAssets to the active plan, not to settings", () => {
      mockNetWorthData = { ...defaultNetWorthData, portfolios: [] }
      render(<NetWorthTab />)
      fireEvent.change(screen.getByLabelText(/Cash & Bank Accounts/), {
        target: { value: "10000" },
      })
      flushDebouncedSave()
      expect(mockUpdate).toHaveBeenCalledWith("jrn-1", {
        manualAssets: JSON.stringify({ CASH: 10000 }),
      })
    })

    it("merges into the plan's existing manual assets", () => {
      mockNetWorthData = { ...defaultNetWorthData, portfolios: [] }
      mockActivePlan = makePlan({
        manualAssets: JSON.stringify({ CASH: 5000, EQUITY: 20000 }),
      })
      render(<NetWorthTab />)
      fireEvent.change(screen.getByLabelText(/ETFs/), {
        target: { value: "1000" },
      })
      flushDebouncedSave()
      expect(mockUpdate).toHaveBeenCalledWith("jrn-1", {
        manualAssets: JSON.stringify({ CASH: 5000, EQUITY: 20000, ETF: 1000 }),
      })
    })

    it("saves once for a burst of keystrokes in one box", () => {
      mockNetWorthData = { ...defaultNetWorthData, portfolios: [] }
      render(<NetWorthTab />)
      const cash = screen.getByLabelText(/Cash & Bank Accounts/)
      fireEvent.change(cash, { target: { value: "1" } })
      fireEvent.change(cash, { target: { value: "10" } })
      fireEvent.change(cash, { target: { value: "100" } })
      expect(mockUpdate).not.toHaveBeenCalled()

      flushDebouncedSave()

      expect(mockUpdate).toHaveBeenCalledTimes(1)
      expect(mockUpdate).toHaveBeenCalledWith("jrn-1", {
        manualAssets: JSON.stringify({ CASH: 100 }),
      })
    })

    it("keeps both categories edited inside one debounce window", () => {
      // The plan only re-reads once the PATCH lands, so a second category
      // typed before then would otherwise be merged onto a stale record and
      // drop the first.
      mockNetWorthData = { ...defaultNetWorthData, portfolios: [] }
      render(<NetWorthTab />)
      fireEvent.change(screen.getByLabelText(/Cash & Bank Accounts/), {
        target: { value: "5000" },
      })
      fireEvent.change(screen.getByLabelText(/ETFs/), {
        target: { value: "1000" },
      })

      flushDebouncedSave()

      expect(mockUpdate).toHaveBeenCalledTimes(1)
      expect(mockUpdate).toHaveBeenCalledWith("jrn-1", {
        manualAssets: JSON.stringify({ CASH: 5000, ETF: 1000 }),
      })
    })

    it("pre-populates manual asset inputs from the plan", () => {
      mockNetWorthData = { ...defaultNetWorthData, portfolios: [] }
      mockActivePlan = makePlan({
        manualAssets: JSON.stringify({ CASH: 5000, EQUITY: 20000 }),
      })
      render(<NetWorthTab />)
      expect(screen.getByLabelText(/Cash & Bank Accounts/)).toHaveValue(5000)
    })
  })

  // ARIA radiogroup pattern: the group is one tab stop, and the arrows move
  // within it. Without this the buttons were three separate tab stops and a
  // keyboard user could not change the selection with the arrows at all.
  describe("keyboard navigation over the treatment group", () => {
    it("is a single tab stop, landing on the checked option", () => {
      mockActivePlan = makePlan({
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      render(<NetWorthTab />)

      expect(keep("ALPHA")).toHaveAttribute("tabindex", "-1")
      expect(sell("ALPHA")).toHaveAttribute("tabindex", "0")
      expect(exclude("ALPHA")).toHaveAttribute("tabindex", "-1")
    })

    it("ArrowRight moves the selection on", () => {
      render(<NetWorthTab />)
      fireEvent.keyDown(keep("ALPHA"), { key: "ArrowRight" })

      expect(lastUpdateBody()).toEqual({
        excludedPortfolioIds: JSON.stringify([]),
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      expect(sell("ALPHA")).toHaveFocus()
    })

    it("ArrowDown moves the selection on as well", () => {
      render(<NetWorthTab />)
      fireEvent.keyDown(keep("ALPHA"), { key: "ArrowDown" })

      expect(lastUpdateBody()).toEqual({
        excludedPortfolioIds: JSON.stringify([]),
        liquidatedPortfolioIds: JSON.stringify(["pf-1"]),
      })
    })

    it("ArrowLeft wraps back round to the last option", () => {
      render(<NetWorthTab />)
      fireEvent.keyDown(keep("ALPHA"), { key: "ArrowLeft" })

      expect(lastUpdateBody()).toEqual({
        excludedPortfolioIds: JSON.stringify(["pf-1"]),
        liquidatedPortfolioIds: JSON.stringify([]),
      })
      expect(exclude("ALPHA")).toHaveFocus()
    })

    it("ArrowRight wraps forward from the last option", () => {
      mockActivePlan = makePlan({
        excludedPortfolioIds: JSON.stringify(["pf-1"]),
      })
      render(<NetWorthTab />)
      fireEvent.keyDown(exclude("ALPHA"), { key: "ArrowRight" })

      expect(lastUpdateBody()).toEqual({
        excludedPortfolioIds: JSON.stringify([]),
        liquidatedPortfolioIds: JSON.stringify([]),
      })
      expect(keep("ALPHA")).toHaveFocus()
    })

    it("stays inside the portfolio's own group", () => {
      render(<NetWorthTab />)
      fireEvent.keyDown(keep("BETA"), { key: "ArrowRight" })

      expect(mockUpdate).toHaveBeenCalledTimes(1)
      expect(lastUpdateBody()).toEqual({
        excludedPortfolioIds: JSON.stringify([]),
        liquidatedPortfolioIds: JSON.stringify(["pf-2"]),
      })
      expect(sell("BETA")).toHaveFocus()
    })

    it("leaves other keys to the browser", () => {
      render(<NetWorthTab />)
      fireEvent.keyDown(keep("ALPHA"), { key: "Tab" })
      fireEvent.keyDown(keep("ALPHA"), { key: "a" })

      expect(mockUpdate).not.toHaveBeenCalled()
    })
  })

  describe("with no plan to write to", () => {
    it("disables the treatment controls rather than dropping the write", () => {
      mockActivePlan = undefined
      render(<NetWorthTab />)
      expect(keep("ALPHA")).toBeDisabled()
      fireEvent.click(exclude("ALPHA"))
      expect(mockUpdate).not.toHaveBeenCalled()
    })
  })
})
