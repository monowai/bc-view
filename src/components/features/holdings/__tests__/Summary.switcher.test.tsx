import React from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import SummaryHeader, { SummaryHeaderMobile } from "../Summary"
import HoldingsHeader from "../HoldingsHeader"
import { makePortfolio } from "@test-fixtures/beancounter"
import { Holdings } from "types/beancounter"

const mockPush = jest.fn()
jest.mock("next/router", () => ({
  useRouter: () => ({
    pathname: "/holdings/[code]",
    query: { code: "ALPHA" },
    push: mockPush,
  }),
}))

jest.mock("@lib/holdings/holdingState", () => ({
  useHoldingState: () => ({
    asAt: new Date("2024-01-01"),
    setAsAt: jest.fn(),
    displayCurrency: { mode: "PORTFOLIO" },
  }),
}))

const alpha = makePortfolio({ id: "pf-1", code: "ALPHA", name: "Alpha" })
const beta = makePortfolio({ id: "pf-2", code: "BETA", name: "Beta" })

const renderDesktop = (
  props: Partial<React.ComponentProps<typeof SummaryHeader>>,
): void => {
  render(
    <table>
      <SummaryHeader portfolio={alpha} {...props} />
    </table>,
  )
}

describe("Holdings header portfolio switcher", () => {
  beforeEach(() => mockPush.mockClear())

  it("opens the chosen portfolio's holdings", () => {
    renderDesktop({ portfolios: [alpha, beta] })

    const select = screen.getByRole("combobox", { name: "Portfolio" })
    expect(select).toHaveValue("pf-1")
    fireEvent.change(select, { target: { value: "pf-2" } })

    expect(mockPush).toHaveBeenCalledWith("/holdings/BETA")
  })

  it("shows the plain name when the user has one portfolio", () => {
    renderDesktop({ portfolios: [alpha] })

    expect(screen.queryByRole("combobox", { name: "Portfolio" })).toBeNull()
    expect(screen.getByText("Alpha")).toBeInTheDocument()
  })

  it("shows no switcher in the aggregated view", () => {
    renderDesktop({ portfolios: [alpha, beta], isAggregated: true })

    expect(screen.queryByRole("combobox", { name: "Portfolio" })).toBeNull()
  })

  it("shows no switcher for a portfolio not in the user's list", () => {
    const shared = makePortfolio({ id: "pf-9", code: "SHARED", name: "Shared" })
    renderDesktop({ portfolio: shared, portfolios: [alpha, beta] })

    expect(screen.queryByRole("combobox", { name: "Portfolio" })).toBeNull()
    expect(screen.getByText("Shared")).toBeInTheDocument()
  })

  it("shows no switcher for a shared portfolio with one of the user's codes", () => {
    const shared = makePortfolio({ id: "pf-9", code: "ALPHA", name: "Shared" })
    renderDesktop({ portfolio: shared, portfolios: [alpha, beta] })

    expect(screen.queryByRole("combobox", { name: "Portfolio" })).toBeNull()
  })

  it("offers the switcher in the mobile and tablet headers", () => {
    render(<SummaryHeaderMobile portfolio={alpha} portfolios={[alpha, beta]} />)

    expect(screen.getAllByRole("combobox", { name: "Portfolio" })).toHaveLength(
      2,
    )
  })

  it("encodes the chosen portfolio code in the URL", () => {
    const spaced = makePortfolio({ id: "pf-3", code: "A/B C", name: "Spaced" })
    renderDesktop({ portfolios: [alpha, spaced] })

    fireEvent.change(screen.getByRole("combobox", { name: "Portfolio" }), {
      target: { value: "pf-3" },
    })

    expect(mockPush).toHaveBeenCalledWith("/holdings/A%2FB%20C")
  })

  it("keeps the switcher on desktop in views with no desktop header", () => {
    const holdings = { totals: {}, currency: alpha.currency } as Holdings
    const { rerender } = render(
      <HoldingsHeader
        portfolio={alpha}
        holdings={holdings}
        viewMode="summary"
        onViewModeChange={jest.fn()}
        portfolios={[alpha, beta]}
        mobileOnly
      />,
    )
    expect(screen.getByTestId("tablet-header")).not.toHaveClass("xl:hidden")

    rerender(
      <HoldingsHeader
        portfolio={alpha}
        holdings={holdings}
        viewMode="chart"
        onViewModeChange={jest.fn()}
        portfolios={[alpha, beta]}
      />,
    )
    expect(screen.getByTestId("tablet-header")).not.toHaveClass("xl:hidden")

    rerender(
      <HoldingsHeader
        portfolio={alpha}
        holdings={holdings}
        viewMode="table"
        onViewModeChange={jest.fn()}
        portfolios={[alpha, beta]}
      />,
    )
    expect(screen.getByTestId("tablet-header")).toHaveClass("xl:hidden")
  })
})
