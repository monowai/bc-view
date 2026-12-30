import React from "react"
import { render, screen, fireEvent, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import PerformanceChart from "../PerformanceChart"
import useSwr from "swr"
import { PerformanceResponse } from "types/beancounter"

const mockMutate = jest.fn()
jest.mock("swr", () => ({
  __esModule: true,
  default: jest.fn(),
  useSWRConfig: () => ({ mutate: mockMutate }),
}))
const mockUseSwr = useSwr as jest.MockedFunction<typeof useSwr>

// Mock the usePrivacyMode hook
jest.mock("@hooks/usePrivacyMode", () => ({
  usePrivacyMode: jest.fn(() => ({
    hideValues: false,
    toggleHideValues: jest.fn(),
  })),
}))

// Mock the useUserPreferences hook
jest.mock("@contexts/UserPreferencesContext", () => ({
  useUserPreferences: jest.fn(() => ({
    preferences: { enableTwr: false },
    isLoading: false,
    refetch: jest.fn(),
  })),
}))

const { usePrivacyMode } = jest.requireMock("@hooks/usePrivacyMode")
const { useUserPreferences } = jest.requireMock(
  "@contexts/UserPreferencesContext",
)

// Mock recharts to avoid canvas/SVG issues in JSDOM
// AreaChart renders as <svg> so the real component's SVG-only children
// (<defs>, <linearGradient>, <stop>) sit in a valid SVG context and React
// doesn't warn about their camelCase tag names. Other recharts children
// render as <g> to stay valid inside the SVG.
jest.mock("recharts", () => ({
  AreaChart: ({ children }: { children: React.ReactNode }) => (
    <svg data-testid="area-chart">{children}</svg>
  ),
  Area: ({ dataKey }: { dataKey: string }) => (
    <g data-testid={`area-${dataKey}`} />
  ),
  LineChart: ({ children }: { children: React.ReactNode }) => (
    <svg data-testid="line-chart">{children}</svg>
  ),
  Line: ({ dataKey }: { dataKey: string }) => (
    <g data-testid={`line-${dataKey}`} />
  ),
  Legend: () => <g data-testid="legend" />,
  XAxis: () => <g />,
  YAxis: () => <g />,
  Tooltip: () => <g />,
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  ReferenceLine: () => <g />,
}))

const mockPerformanceData: PerformanceResponse = {
  data: {
    currency: { code: "USD", symbol: "$", name: "US Dollar" },
    series: [
      {
        date: "2024-01-01",
        growthOf1000: 1000,
        marketValue: 50000,
        netContributions: 50000,
        cumulativeReturn: 0,
        cumulativeDividends: 0,
      },
      {
        date: "2024-06-01",
        growthOf1000: 1080,
        marketValue: 58000,
        netContributions: 52000,
        cumulativeReturn: 0.08,
        cumulativeDividends: 500,
      },
      {
        date: "2024-12-01",
        growthOf1000: 1150,
        marketValue: 65000,
        netContributions: 55000,
        cumulativeReturn: 0.15,
        cumulativeDividends: 1200,
      },
    ],
  },
}

describe("PerformanceChart", () => {
  beforeEach(() => {
    mockUseSwr.mockReset()
    mockMutate.mockReset()
    usePrivacyMode.mockReturnValue({
      hideValues: false,
      toggleHideValues: jest.fn(),
    })
    useUserPreferences.mockReturnValue({
      preferences: { enableTwr: false },
      isLoading: false,
      refetch: jest.fn(),
    })
    jest.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it("renders loading state", () => {
    mockUseSwr.mockReturnValue({
      data: undefined,
      isLoading: true,
      error: undefined,
    } as ReturnType<typeof useSwr>)

    render(<PerformanceChart portfolioCode="TEST" />)

    const pulseElements = document.querySelectorAll(".animate-pulse")
    expect(pulseElements.length).toBeGreaterThan(0)
  })

  it("renders error state", () => {
    mockUseSwr.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: { message: "Network error" },
    } as ReturnType<typeof useSwr>)

    render(<PerformanceChart portfolioCode="TEST" />)

    expect(
      screen.getByText("Failed to load performance data"),
    ).toBeInTheDocument()
  })

  it("renders empty state when no series data", () => {
    mockUseSwr.mockReturnValue({
      data: {
        data: {
          currency: { code: "USD", symbol: "$", name: "US Dollar" },
          series: [],
        },
      },
      isLoading: false,
      error: undefined,
    } as ReturnType<typeof useSwr>)

    render(<PerformanceChart portfolioCode="TEST" />)

    expect(
      screen.getByText("No performance data available for this period"),
    ).toBeInTheDocument()
  })

  it("names the holdings its figures leave out", () => {
    mockUseSwr.mockReturnValue({
      data: {
        data: {
          ...mockPerformanceData.data,
          leftOut: [
            { assetId: "p", code: "P", name: "Pension", reason: "NO_COST" },
          ],
        },
      },
      isLoading: false,
      error: undefined,
    } as ReturnType<typeof useSwr>)

    render(<PerformanceChart portfolioCode="TEST" />)

    expect(screen.getByText("without Pension")).toBeInTheDocument()
  })

  it("says why there is no growth when all that is held is kept out of it", () => {
    mockUseSwr.mockReturnValue({
      data: {
        data: {
          ...mockPerformanceData.data,
          series: mockPerformanceData.data.series.map((point) => ({
            ...point,
            growthOf1000: null,
            cumulativeReturn: null,
            netContributions: null,
          })),
          leftOut: [
            { assetId: "h", code: "H", name: "House", reason: "NOT_MEASURED" },
          ],
        },
      },
      isLoading: false,
      error: undefined,
    } as ReturnType<typeof useSwr>)

    render(<PerformanceChart portfolioCode="TEST" />)

    expect(screen.getByTestId("no-growth")).toHaveTextContent(
      /^No growth to showHouse is kept out of performance$/,
    )
    expect(screen.queryByText("TWR Return")).not.toBeInTheDocument()
    expect(screen.queryByTestId("area-investmentGain")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "1Y" })).toBeInTheDocument()
  })

  it("shows gain chart by default", () => {
    mockUseSwr.mockReturnValue({
      data: mockPerformanceData,
      isLoading: false,
      error: undefined,
    } as ReturnType<typeof useSwr>)

    render(<PerformanceChart portfolioCode="TEST" />)

    expect(screen.getByTestId("area-investmentGain")).toBeInTheDocument()
    expect(screen.queryByTestId("area-windowDividends")).not.toBeInTheDocument()
  })

  it("switches to guide when tab is clicked", () => {
    mockUseSwr.mockReturnValue({
      data: mockPerformanceData,
      isLoading: false,
      error: undefined,
    } as ReturnType<typeof useSwr>)

    render(<PerformanceChart portfolioCode="TEST" />)

    fireEvent.click(screen.getByRole("tab", { name: "Guide" }))

    expect(screen.getByTestId("performance-guide")).toBeInTheDocument()
    expect(screen.queryByTestId("area-investmentGain")).not.toBeInTheDocument()
  })

  it("switches back to gain chart from guide", () => {
    mockUseSwr.mockReturnValue({
      data: mockPerformanceData,
      isLoading: false,
      error: undefined,
    } as ReturnType<typeof useSwr>)

    render(<PerformanceChart portfolioCode="TEST" />)

    fireEvent.click(screen.getByRole("tab", { name: "Guide" }))
    fireEvent.click(
      screen.getByRole("tab", { name: "Value less contributions" }),
    )

    expect(screen.getByTestId("area-investmentGain")).toBeInTheDocument()
    expect(screen.queryByTestId("performance-guide")).not.toBeInTheDocument()
  })

  it("shows educational content about TWR and XIRR in guide tab", () => {
    mockUseSwr.mockReturnValue({
      data: mockPerformanceData,
      isLoading: false,
      error: undefined,
    } as ReturnType<typeof useSwr>)

    render(<PerformanceChart portfolioCode="TEST" />)

    fireEvent.click(screen.getByRole("tab", { name: "Guide" }))

    const guide = screen.getByTestId("performance-guide")
    expect(
      screen.getByText("TWR Return (Time-Weighted Return)"),
    ).toBeInTheDocument()
    expect(
      screen.getByText("XIRR (Personal Rate of Return)"),
    ).toBeInTheDocument()
    expect(screen.getByText("Contributions & Dividends")).toBeInTheDocument()
    expect(guide.textContent).toContain("eliminates the effect of cash flow")
    expect(guide.textContent).toContain("return a year")
  })

  it("displays TWR percentage in stats header", () => {
    mockUseSwr.mockReturnValue({
      data: mockPerformanceData,
      isLoading: false,
      error: undefined,
    } as ReturnType<typeof useSwr>)

    render(<PerformanceChart portfolioCode="TEST" />)

    expect(screen.getByText("+15.00%")).toBeInTheDocument()
  })

  it("displays investment gain in stats header", () => {
    mockUseSwr.mockReturnValue({
      data: mockPerformanceData,
      isLoading: false,
      error: undefined,
    } as ReturnType<typeof useSwr>)

    render(<PerformanceChart portfolioCode="TEST" />)

    // Not the "Net Gain" of the header, which svc-position works out otherwise.
    expect(screen.getByText("+$10K").parentElement).toHaveTextContent(
      "Value less contributions",
    )
    expect(screen.queryByText(/Gain/)).not.toBeInTheDocument()
  })

  it("displays portfolio value in stats header", () => {
    mockUseSwr.mockReturnValue({
      data: mockPerformanceData,
      isLoading: false,
      error: undefined,
    } as ReturnType<typeof useSwr>)

    render(<PerformanceChart portfolioCode="TEST" />)

    expect(screen.getByText("$65K")).toBeInTheDocument()
  })

  it("displays dividend info in gain subtitle", () => {
    mockUseSwr.mockReturnValue({
      data: mockPerformanceData,
      isLoading: false,
      error: undefined,
    } as ReturnType<typeof useSwr>)

    render(<PerformanceChart portfolioCode="TEST" />)

    expect(
      screen.getByText("incl. $1K dividends (1.85% yield)"),
    ).toBeInTheDocument()
  })

  describe("with holdings left out of the income", () => {
    const [first, , last] = mockPerformanceData.data.series
    const renderWith = (
      cumulativeDividends: number | null,
      data: Partial<PerformanceResponse["data"]>,
    ): HTMLElement => {
      mockUseSwr.mockReturnValue({
        data: {
          data: {
            ...mockPerformanceData.data,
            series: [first, { ...last, cumulativeDividends }],
            ...data,
          },
        },
        isLoading: false,
        error: undefined,
      } as ReturnType<typeof useSwr>)
      return render(<PerformanceChart portfolioCode="TEST" />).container
    }
    const savings = {
      assetId: "s",
      code: "S",
      name: "Savings",
      reason: "NO_RATE" as const,
    }

    it("names them at the income line alone", () => {
      const container = renderWith(1200, { incomeLeftOut: [savings] })
      expect(container).toHaveTextContent(
        "incl. $1K dividends (1.85% yield)without Savings",
      )
      expect(screen.getAllByText(/without/)).toHaveLength(1)
    })

    it("says the income is not known when none of it is", () => {
      expect(renderWith(null, { incomeLeftOut: [savings] })).toHaveTextContent(
        "incl. – dividendswithout Savings",
      )
    })

    it("names an overdrawn account like any other", () => {
      expect(
        renderWith(1200, { incomeLeftOut: [{ ...savings, debt: true }] }),
      ).toHaveTextContent("yield)without Savings")
    })

    it("says nothing when an older service sends no list", () => {
      expect(renderWith(1200, {})).not.toHaveTextContent("without")
    })
  })

  it("renders time range selector buttons", () => {
    mockUseSwr.mockReturnValue({
      data: mockPerformanceData,
      isLoading: false,
      error: undefined,
    } as ReturnType<typeof useSwr>)

    render(<PerformanceChart portfolioCode="TEST" />)

    expect(screen.getByText("3M")).toBeInTheDocument()
    expect(screen.getByText("6M")).toBeInTheDocument()
    expect(screen.getByText("1Y")).toBeInTheDocument()
    expect(screen.getByText("2Y")).toBeInTheDocument()
    expect(screen.getByText("ALL")).toBeInTheDocument()
  })

  it("changes months parameter when time range is clicked", () => {
    mockUseSwr.mockReturnValue({
      data: mockPerformanceData,
      isLoading: false,
      error: undefined,
    } as ReturnType<typeof useSwr>)

    render(<PerformanceChart portfolioCode="TEST" />)

    expect(mockUseSwr).toHaveBeenCalledWith(
      "/api/performance/TEST?months=12",
      expect.any(Function),
    )

    fireEvent.click(screen.getByText("6M"))

    expect(mockUseSwr).toHaveBeenCalledWith(
      "/api/performance/TEST?months=6",
      expect.any(Function),
    )
  })

  it("shows contributed amount", () => {
    mockUseSwr.mockReturnValue({
      data: mockPerformanceData,
      isLoading: false,
      error: undefined,
    } as ReturnType<typeof useSwr>)

    render(<PerformanceChart portfolioCode="TEST" />)

    expect(screen.getByText("$55K contributed")).toBeInTheDocument()
  })

  describe("privacy mode", () => {
    it("hides dollar amounts but shows percentages when privacy mode is enabled", () => {
      usePrivacyMode.mockReturnValue({
        hideValues: true,
        toggleHideValues: jest.fn(),
      })
      mockUseSwr.mockReturnValue({
        data: mockPerformanceData,
        isLoading: false,
        error: undefined,
      } as ReturnType<typeof useSwr>)

      render(<PerformanceChart portfolioCode="TEST" />)

      // Percentages should still be visible
      expect(screen.getByText("+15.00%")).toBeInTheDocument()

      // Dollar amounts should be masked
      expect(screen.queryByText("$65K")).not.toBeInTheDocument()
      expect(screen.queryByText("+$10K")).not.toBeInTheDocument()

      // Multiple elements should show masked values
      const maskedElements = screen.getAllByText(/\*\*\*\*/)
      expect(maskedElements.length).toBeGreaterThanOrEqual(2)

      // Dividend info should mask dollar amount but keep yield percentage
      expect(
        screen.getByText(/incl\. \*\*\*\* dividends \(1\.85% yield\)/),
      ).toBeInTheDocument()
    })
  })

  describe("responsive layout", () => {
    it("hides Portfolio Value column on mobile with hidden sm:block", () => {
      mockUseSwr.mockReturnValue({
        data: mockPerformanceData,
        isLoading: false,
        error: undefined,
      } as ReturnType<typeof useSwr>)

      render(<PerformanceChart portfolioCode="TEST" />)

      const portfolioValueLabel = screen.getByText("Portfolio Value")
      const portfolioValueColumn = portfolioValueLabel.parentElement
      expect(portfolioValueColumn).toHaveClass("hidden", "sm:block")
    })
  })

  describe("cache reset button", () => {
    it("is hidden when enableTwr is false", () => {
      mockUseSwr.mockReturnValue({
        data: mockPerformanceData,
        isLoading: false,
        error: undefined,
      } as ReturnType<typeof useSwr>)

      render(<PerformanceChart portfolioCode="TEST" />)

      expect(
        screen.queryByLabelText("Reset performance cache"),
      ).not.toBeInTheDocument()
    })

    it("is visible when enableTwr is true", () => {
      useUserPreferences.mockReturnValue({
        preferences: { enableTwr: true },
        isLoading: false,
        refetch: jest.fn(),
      })
      mockUseSwr.mockReturnValue({
        data: mockPerformanceData,
        isLoading: false,
        error: undefined,
      } as ReturnType<typeof useSwr>)

      render(<PerformanceChart portfolioCode="TEST" />)

      expect(
        screen.getByLabelText("Reset performance cache"),
      ).toBeInTheDocument()
    })

    it("calls DELETE API and triggers SWR mutate on click", async () => {
      useUserPreferences.mockReturnValue({
        preferences: { enableTwr: true },
        isLoading: false,
        refetch: jest.fn(),
      })
      mockUseSwr.mockReturnValue({
        data: mockPerformanceData,
        isLoading: false,
        error: undefined,
      } as ReturnType<typeof useSwr>)

      render(<PerformanceChart portfolioCode="TEST" />)

      fireEvent.click(screen.getByLabelText("Reset performance cache"))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          "/api/performance/TEST/reset",
          { method: "DELETE" },
        )
      })

      await waitFor(() => {
        expect(mockMutate).toHaveBeenCalledWith(
          "/api/performance/TEST?months=12",
        )
      })
    })
  })

  describe("backfill button", () => {
    it("is hidden when enableTwr is false", () => {
      mockUseSwr.mockReturnValue({
        data: mockPerformanceData,
        isLoading: false,
        error: undefined,
      } as ReturnType<typeof useSwr>)

      render(<PerformanceChart portfolioCode="TEST" />)

      expect(
        screen.queryByLabelText("Load historical prices"),
      ).not.toBeInTheDocument()
    })

    it("is visible when enableTwr is true", () => {
      useUserPreferences.mockReturnValue({
        preferences: { enableTwr: true },
        isLoading: false,
        refetch: jest.fn(),
      })
      mockUseSwr.mockReturnValue({
        data: mockPerformanceData,
        isLoading: false,
        error: undefined,
      } as ReturnType<typeof useSwr>)

      render(<PerformanceChart portfolioCode="TEST" />)

      expect(
        screen.getByLabelText("Load historical prices"),
      ).toBeInTheDocument()
    })

    it("calls POST API and triggers SWR mutate on click", async () => {
      useUserPreferences.mockReturnValue({
        preferences: { enableTwr: true },
        isLoading: false,
        refetch: jest.fn(),
      })
      mockUseSwr.mockReturnValue({
        data: mockPerformanceData,
        isLoading: false,
        error: undefined,
      } as ReturnType<typeof useSwr>)

      jest.spyOn(global, "fetch").mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            status: "ok",
            datesProcessed: 12,
            assetsProcessed: 5,
          }),
      } as Response)

      render(<PerformanceChart portfolioCode="TEST" />)

      fireEvent.click(screen.getByLabelText("Load historical prices"))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith("/api/prices/backfill/TEST", {
          method: "POST",
        })
      })

      await waitFor(() => {
        expect(mockMutate).toHaveBeenCalledWith(
          "/api/performance/TEST?months=12",
        )
      })
    })
  })

  describe("data coverage banner", () => {
    it("shows info banner when firstTradeDate is after selected range start", () => {
      // Use a date that's only 2 months ago — well within the default 12-month window
      const now = new Date()
      const recentDate = new Date(now)
      recentDate.setMonth(recentDate.getMonth() - 2)
      const firstTradeDate = recentDate.toISOString().slice(0, 10)

      const dataWithFirstTrade: PerformanceResponse = {
        data: {
          ...mockPerformanceData.data,
          firstTradeDate,
        },
      }
      mockUseSwr.mockReturnValue({
        data: dataWithFirstTrade,
        isLoading: false,
        error: undefined,
      } as ReturnType<typeof useSwr>)

      // Default is 12 months, firstTradeDate is only 2 months of data
      render(<PerformanceChart portfolioCode="TEST" />)

      expect(screen.getByText(/Portfolio data starts/)).toBeInTheDocument()
    })

    it("hides info banner when firstTradeDate is not provided", () => {
      mockUseSwr.mockReturnValue({
        data: mockPerformanceData,
        isLoading: false,
        error: undefined,
      } as ReturnType<typeof useSwr>)

      render(<PerformanceChart portfolioCode="TEST" />)

      expect(
        screen.queryByText(/Portfolio data starts/),
      ).not.toBeInTheDocument()
    })
  })

  describe("benchmark overlay", () => {
    const indexListResponse = {
      data: {
        "^GSPC": {
          id: "^GSPC",
          code: "^GSPC",
          name: "S&P 500",
          marketCode: "INDEX",
        },
        "^FTSE": {
          id: "^FTSE",
          code: "^FTSE",
          name: "FTSE 100",
          marketCode: "INDEX",
        },
      },
    }

    /**
     * Route useSwr by URL so the perf, index-list, and benchmark calls each
     * get the right payload. Null keys (lazy fetches) get undefined.
     */
    function mockSwrByUrl(benchmarkData?: PerformanceResponse): void {
      mockUseSwr.mockImplementation((key) => {
        if (key === null || typeof key !== "string") {
          return {
            data: undefined,
            isLoading: false,
            error: undefined,
          } as ReturnType<typeof useSwr>
        }
        if (key.startsWith("/api/performance/") && key.includes("benchmark")) {
          return {
            data: benchmarkData,
            isLoading: false,
            error: undefined,
          } as ReturnType<typeof useSwr>
        }
        if (key === "/api/assets/market/INDEX") {
          return {
            data: indexListResponse,
            isLoading: false,
            error: undefined,
          } as ReturnType<typeof useSwr>
        }
        return {
          data: mockPerformanceData,
          isLoading: false,
          error: undefined,
        } as ReturnType<typeof useSwr>
      })
    }

    it("renders the vs Benchmark tab", () => {
      mockSwrByUrl()
      render(<PerformanceChart portfolioCode="TEST" />)
      expect(
        screen.getByRole("tab", { name: "vs Benchmark" }),
      ).toBeInTheDocument()
    })

    it("shows index dropdown options when benchmark tab is opened", () => {
      mockSwrByUrl()
      render(<PerformanceChart portfolioCode="TEST" />)

      fireEvent.click(screen.getByRole("tab", { name: "vs Benchmark" }))

      const select = screen.getByLabelText("Compare against:")
      expect(select).toBeInTheDocument()
      expect(
        screen.getByRole("option", { name: /S&P 500/ }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole("option", { name: /FTSE 100/ }),
      ).toBeInTheDocument()
    })

    it("does not fetch the index list until benchmark tab is opened", () => {
      mockSwrByUrl()
      render(<PerformanceChart portfolioCode="TEST" />)

      const initialKeys = mockUseSwr.mock.calls.map((c) => c[0])
      expect(initialKeys).toContain("/api/performance/TEST?months=12")
      expect(initialKeys).not.toContain("/api/assets/market/INDEX")

      fireEvent.click(screen.getByRole("tab", { name: "vs Benchmark" }))

      const afterKeys = mockUseSwr.mock.calls.map((c) => c[0])
      expect(afterKeys).toContain("/api/assets/market/INDEX")
    })

    it("requests benchmark series with selected indexAssetId", async () => {
      const benchmark: PerformanceResponse = {
        data: {
          currency: { code: "USD", symbol: "$", name: "US Dollar" },
          series: [
            {
              date: "2024-01-01",
              growthOf1000: 1000,
              marketValue: 0,
              netContributions: 0,
              cumulativeReturn: 0,
              cumulativeDividends: 0,
            },
            {
              date: "2024-12-01",
              growthOf1000: 1120,
              marketValue: 0,
              netContributions: 0,
              cumulativeReturn: 0.12,
              cumulativeDividends: 0,
            },
          ],
        },
      }
      mockSwrByUrl(benchmark)
      render(<PerformanceChart portfolioCode="TEST" />)

      fireEvent.click(screen.getByRole("tab", { name: "vs Benchmark" }))
      fireEvent.change(screen.getByLabelText("Compare against:"), {
        target: { value: "^GSPC" },
      })

      await waitFor(() => {
        const keys = mockUseSwr.mock.calls.map((c) => c[0])
        expect(keys).toContain(
          "/api/performance/TEST/benchmark?indexAssetId=%5EGSPC&months=12",
        )
      })

      expect(screen.getByTestId("line-portfolio")).toBeInTheDocument()
      expect(screen.getByTestId("line-benchmark")).toBeInTheDocument()
    })
  })

  it("shows no growth, rather than 0%, once the portfolio is worth less than nothing", () => {
    const { data } = mockPerformanceData
    mockUseSwr.mockReturnValue({
      data: {
        ...mockPerformanceData,
        data: {
          ...data,
          series: data.series.map((point, i) =>
            i === data.series.length - 1
              ? { ...point, growthOf1000: null, cumulativeReturn: null }
              : point,
          ),
        },
      },
      isLoading: false,
      error: undefined,
    } as ReturnType<typeof useSwr>)

    render(<PerformanceChart portfolioCode="TEST" />)

    expect(screen.getByText("TWR Return").nextSibling).toHaveTextContent(/^–$/)
  })

  it("shows a dash for a gain that is not known, never 0", () => {
    const [first, , last] = mockPerformanceData.data.series
    mockUseSwr.mockReturnValue({
      data: {
        data: {
          ...mockPerformanceData.data,
          series: [
            first,
            {
              ...last,
              marketValue: null,
              growthOf1000: null,
              cumulativeReturn: null,
            },
          ],
        },
      },
      isLoading: false,
      error: undefined,
    } as ReturnType<typeof useSwr>)

    const { container } = render(<PerformanceChart portfolioCode="TEST" />)

    expect(screen.getAllByText("–").length).toBeGreaterThan(0)
    expect(container).not.toHaveTextContent("NaN")
    expect(container).not.toHaveTextContent("-$55")
  })
})
