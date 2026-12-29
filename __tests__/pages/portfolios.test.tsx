import React from "react"
import { act, render, screen, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"

jest.mock("react-markdown", () => {
  return function MockMarkdown({ children }: { children: string }) {
    return <div data-testid="markdown">{children}</div>
  }
})
jest.mock("remark-gfm", () => () => {})

import Portfolios from "@pages/portfolios"
import useSWR from "swr"
import { beforeEach, afterEach, describe, it } from "@jest/globals"
import { makeNetWorth, USD } from "@test-fixtures/beancounter"
import { portfolioResult, mockUserProfile } from "../fixtures"

// Cast to any since withPageAuthRequired HOC strips prop types in v4
const PortfoliosPage = Portfolios as React.ComponentType<any>

// Mock useSWR with specific data setup
jest.mock("swr", () => ({
  __esModule: true, // This property makes Jest treat it like an ES module
  default: jest.fn(), // This ensures the default export is a mock function
}))

// Setup the mock data for useSWR as needed before each test

let netWorthAnswer: Record<string, unknown>

// Mock fetch for /api/currencies
const mockFetch = jest.fn()
global.fetch = mockFetch

describe("Portfolios Page", () => {
  beforeEach(() => {
    // Mock fetch to respond based on URL
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/currencies") {
        return Promise.resolve({
          json: () =>
            Promise.resolve({
              data: [{ code: "USD", name: "Dollar", symbol: "$" }],
            }),
        })
      }
      // Default for any other fetch (e.g. /api/fx)
      return Promise.resolve({
        json: () => Promise.resolve({ data: {} }),
      })
    })

    netWorthAnswer = { data: undefined, isLoading: false }
    ;(useSWR as jest.Mock).mockImplementation((key: string | null) =>
      key?.startsWith("/api/net-worth")
        ? netWorthAnswer
        : {
            data: key === "/api/currencies" ? { data: [USD] } : portfolioResult,
            error: null,
            mutate: jest.fn(),
          },
    )
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  it("renders the portfolios table when data is available", async () => {
    render(<PortfoliosPage user={mockUserProfile} />)

    // Wait for portfolio table to render (requires currencies + FX rates to load)
    await waitFor(() => {
      expect(screen.getByText("Code")).toBeInTheDocument()
    })
    // Page has both mobile and desktop layouts, so P123 appears twice
    expect(screen.getAllByText("P123").length).toBeGreaterThan(0)
    expect(screen.getAllByText("Portfolio 1").length).toBeGreaterThan(0)
    // Base currency symbols appear in both mobile and desktop layouts
    // (Report currency column was removed - we only show base currency now)
    expect(
      screen.getAllByText((_content, element) => {
        return (
          element?.textContent === "$USD" || element?.textContent === "$ USD"
        )
      }).length,
    ).toBeGreaterThan(0)
  })

  it("shows the stored total at once, and the net worth when it is in", async () => {
    netWorthAnswer = { data: undefined, isLoading: true }
    const { rerender } = render(<PortfoliosPage user={mockUserProfile} />)
    // Let the FX rates arrive: the net worth alone is still awaited.
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.queryByTestId("loading")).not.toBeInTheDocument()
    expect(
      screen.getAllByText(portfolioResult.data[0].code).length,
    ).toBeGreaterThan(0)
    await waitFor(() =>
      expect(screen.getByTestId("portfolios-summary")).toHaveTextContent(
        /10,000.00/,
      ),
    )

    const [first] = makeNetWorth().portfolios
    netWorthAnswer = {
      data: {
        data: makeNetWorth({
          holdingsValue: 4_321,
          portfolios: portfolioResult.data.map(({ id }) => ({ ...first, id })),
        }),
      },
      isLoading: false,
    }
    rerender(<PortfoliosPage user={mockUserProfile} />)
    expect(await screen.findByTestId("portfolios-summary")).toHaveTextContent(
      "4,321.00",
    )
  })

  it("handles no portfolios correctly", async () => {
    const mockUseSWR = jest.fn().mockReturnValue({
      data: { data: [] },
      error: null,
      mutate: jest.fn(),
    })
    ;(useSWR as jest.Mock).mockImplementation(() => mockUseSWR())
    render(<PortfoliosPage user={mockUserProfile} />)

    await waitFor(() => {
      expect(screen.getByText("You have no portfolios")).toBeInTheDocument()
    })
  })
})
