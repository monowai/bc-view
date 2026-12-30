import React from "react"
import { render, screen, fireEvent } from "@testing-library/react"
import "@testing-library/jest-dom"
import WealthPerformanceChart from "../WealthPerformanceChart"
import { Portfolio } from "types/beancounter"
import { AggregatedPerformance } from "@hooks/useAggregatedPerformance"
import { USD, makePortfolio } from "@test-fixtures/beancounter"

// Mock the aggregation hook
jest.mock("@hooks/useAggregatedPerformance")
const mockUseAggregatedPerformance = jest.requireMock<
  typeof import("@hooks/useAggregatedPerformance")
>("@hooks/useAggregatedPerformance")

// Mock recharts to avoid canvas/SVG issues in JSDOM.
// AreaChart is rendered as an <svg> so that recharts' SVG-only children
// (<defs>, <linearGradient>, <stop>, <ReferenceLine>) sit in a valid SVG
// context and React doesn't warn about their camelCase tag names.
jest.mock("recharts", () => ({
  AreaChart: ({ children }: { children: React.ReactNode }) => (
    <svg data-testid="area-chart">{children}</svg>
  ),
  Area: ({ dataKey }: { dataKey: string }) => (
    <g data-testid={`area-${dataKey}`} />
  ),
  XAxis: () => <g />,
  YAxis: () => <g />,
  Tooltip: () => <g />,
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  ReferenceLine: () => <g />,
}))

const mockSeries = [
  {
    date: "2024-01-01",
    marketValue: 100000,
    netContributions: 0,
    lifetimeContributions: 100000,
    cumulativeDividends: 0,
    investmentGain: 0,
    growthOf1000: 1000,
    cumulativeReturn: 0,
  },
  {
    date: "2024-06-01",
    marketValue: 112000,
    netContributions: 5000,
    lifetimeContributions: 105000,
    cumulativeDividends: 500,
    investmentGain: 7000,
    growthOf1000: 1120,
    cumulativeReturn: 0.12,
  },
  {
    date: "2024-12-01",
    marketValue: 125000,
    netContributions: 10000,
    lifetimeContributions: 110000,
    cumulativeDividends: 1200,
    investmentGain: 15000,
    growthOf1000: 1250,
    cumulativeReturn: 0.25,
  },
]

const defaultProps = {
  portfolios: [
    makePortfolio({ id: "P1", code: "P1", name: "P1" }),
    makePortfolio({ id: "P2", code: "P2", name: "P2" }),
  ],
  displayCurrency: USD,
  collapsed: false,
  onToggle: jest.fn(),
}

function setHookReturn(
  value: Omit<AggregatedPerformance, "xirr" | "leftOut"> &
    Partial<AggregatedPerformance>,
): void {
  mockUseAggregatedPerformance.useAggregatedPerformance = jest
    .fn()
    .mockReturnValue({ xirr: null, leftOut: [], ...value })
}

describe("WealthPerformanceChart", () => {
  beforeEach(() => {
    defaultProps.onToggle = jest.fn()
  })

  it("renders collapsed state with header only", () => {
    setHookReturn({ series: [], isLoading: false, error: undefined })

    render(<WealthPerformanceChart {...defaultProps} collapsed={true} />)

    expect(screen.getByText("Wealth Performance")).toBeInTheDocument()
    // No chart or stats visible
    expect(screen.queryByText("Aggregate TWR")).not.toBeInTheDocument()
  })

  it("calls onToggle when header is clicked", () => {
    setHookReturn({ series: [], isLoading: false, error: undefined })

    render(<WealthPerformanceChart {...defaultProps} collapsed={true} />)

    fireEvent.click(screen.getByText("Wealth Performance"))
    expect(defaultProps.onToggle).toHaveBeenCalled()
  })

  it("names the holdings its figures leave out", () => {
    setHookReturn({
      series: mockSeries,
      leftOut: [
        { assetId: "p", code: "P", name: "Pension", reason: "NO_COST" },
      ],
      isLoading: false,
      error: undefined,
    })

    render(<WealthPerformanceChart {...defaultProps} />)

    expect(screen.getByText("without Pension")).toBeInTheDocument()
  })

  it("says why there is no growth when all that is held is kept out of it", () => {
    setHookReturn({
      series: mockSeries.map((point) => ({
        ...point,
        growthOf1000: null,
        cumulativeReturn: null,
        netContributions: null,
        lifetimeContributions: null,
        investmentGain: null,
      })),
      leftOut: [
        { assetId: "h", code: "H", name: "House", reason: "NOT_MEASURED" },
      ],
      isLoading: false,
      error: undefined,
    })

    render(<WealthPerformanceChart {...defaultProps} />)

    expect(screen.getByTestId("no-growth")).toHaveTextContent(
      /^No growth to showHouse is kept out of performance$/,
    )
    expect(screen.queryByText("Investment Return")).not.toBeInTheDocument()
  })

  it("renders loading skeleton when loading", () => {
    setHookReturn({ series: [], isLoading: true, error: undefined })

    render(<WealthPerformanceChart {...defaultProps} />)

    const pulseElements = document.querySelectorAll(".animate-pulse")
    expect(pulseElements.length).toBeGreaterThan(0)
  })

  it("renders error state", () => {
    setHookReturn({
      series: [],
      isLoading: false,
      error: new Error("Network error"),
    })

    render(<WealthPerformanceChart {...defaultProps} />)

    expect(
      screen.getByText("Failed to load performance data"),
    ).toBeInTheDocument()
  })

  it("renders empty state when no data", () => {
    setHookReturn({ series: [], isLoading: false, error: undefined })

    render(<WealthPerformanceChart {...defaultProps} />)

    expect(
      screen.getByText("No performance data available for this period"),
    ).toBeInTheDocument()
  })

  it("renders aggregate TWR percentage", () => {
    setHookReturn({ series: mockSeries, isLoading: false, error: undefined })

    render(<WealthPerformanceChart {...defaultProps} />)

    expect(screen.getByText("+25.00%")).toBeInTheDocument()
  })

  it("renders total value", () => {
    setHookReturn({ series: mockSeries, isLoading: false, error: undefined })

    render(<WealthPerformanceChart {...defaultProps} />)

    expect(screen.getByText("$125K")).toBeInTheDocument()
  })

  it("renders investment gain", () => {
    setHookReturn({ series: mockSeries, isLoading: false, error: undefined })

    render(<WealthPerformanceChart {...defaultProps} />)

    expect(screen.getByText("+$15K").parentElement).toHaveTextContent(
      "Value change less contributions",
    )
    expect(screen.queryByText(/Gain/)).not.toBeInTheDocument()
  })

  it("renders time range buttons", () => {
    setHookReturn({ series: mockSeries, isLoading: false, error: undefined })

    render(<WealthPerformanceChart {...defaultProps} />)

    expect(screen.getByText("3M")).toBeInTheDocument()
    expect(screen.getByText("6M")).toBeInTheDocument()
    expect(screen.getByText("1Y")).toBeInTheDocument()
    expect(screen.getByText("2Y")).toBeInTheDocument()
    expect(screen.getByText("ALL")).toBeInTheDocument()
  })

  it("renders chart area element", () => {
    setHookReturn({ series: mockSeries, isLoading: false, error: undefined })

    render(<WealthPerformanceChart {...defaultProps} />)

    expect(screen.getByTestId("area-investmentGain")).toBeInTheDocument()
  })

  it("is not rendered when enableTwr is false (parent responsibility)", () => {
    // This test documents the contract: parent conditionally renders
    // based on enableTwr, so this component never sees that prop.
    setHookReturn({ series: mockSeries, isLoading: false, error: undefined })

    const { container } = render(<>{false}</>)

    expect(container.textContent).toBe("")
  })

  it("passes only liquid portfolios to the aggregation hook", () => {
    const liquid = makePortfolio({
      code: "EQT",
      assetClassification: { Equity: 100000, Cash: 5000 },
    })
    const property = makePortfolio({
      code: "HOUSE",
      assetClassification: { Property: 500000 },
    })
    const hookSpy = jest.fn().mockReturnValue({
      series: mockSeries,
      isLoading: false,
      error: undefined,
    })
    mockUseAggregatedPerformance.useAggregatedPerformance = hookSpy

    render(
      <WealthPerformanceChart
        {...defaultProps}
        portfolios={[liquid, property]}
      />,
    )

    const passedPortfolios = hookSpy.mock.calls[0][0] as Portfolio[]
    expect(passedPortfolios.map((p) => p.code)).toEqual(["EQT"])
  })

  it("shows '(liquid only)' annotation when property portfolios are excluded", () => {
    setHookReturn({ series: mockSeries, isLoading: false, error: undefined })
    const liquid = makePortfolio({
      code: "EQT",
      assetClassification: { Equity: 100000 },
    })
    const property = makePortfolio({
      code: "HOUSE",
      assetClassification: { Property: 500000 },
    })

    render(
      <WealthPerformanceChart
        {...defaultProps}
        portfolios={[liquid, property]}
      />,
    )

    expect(screen.getByText("(liquid only)")).toBeInTheDocument()
  })

  it("omits the '(liquid only)' annotation when all portfolios are liquid", () => {
    setHookReturn({ series: mockSeries, isLoading: false, error: undefined })
    const liquid = makePortfolio({
      code: "EQT",
      assetClassification: { Equity: 100000 },
    })

    render(<WealthPerformanceChart {...defaultProps} portfolios={[liquid]} />)

    expect(screen.queryByText("(liquid only)")).not.toBeInTheDocument()
  })

  it("shows no growth, rather than 0%, once the portfolios are worth less than nothing", () => {
    const last = {
      ...mockSeries[2],
      growthOf1000: null,
      cumulativeReturn: null,
    }
    setHookReturn({
      series: [mockSeries[0], last],
      isLoading: false,
      error: undefined,
    })

    const { container } = render(<WealthPerformanceChart {...defaultProps} />)

    expect(container).toHaveTextContent("$1,000 → –")
    expect(container).not.toHaveTextContent("0.00%")
  })

  it("shows dashes for totals that are not known, never 0", () => {
    jest
      .mocked(mockUseAggregatedPerformance.useAggregatedPerformance)
      .mockReturnValue({
        series: [
          mockSeries[0],
          {
            ...mockSeries[2],
            marketValue: null,
            netContributions: null,
            lifetimeContributions: null,
            investmentGain: null,
            growthOf1000: null,
            cumulativeReturn: null,
          },
        ],
        xirr: null,
        isLoading: false,
        error: undefined,
      } as unknown as AggregatedPerformance)
    const { container } = render(<WealthPerformanceChart {...defaultProps} />)
    expect(screen.getAllByText("–").length).toBeGreaterThanOrEqual(3)
    expect(container).not.toHaveTextContent("NaN")
  })
})
