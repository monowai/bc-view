import React from "react"
import { render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import type { LeftOut } from "types/beancounter"
import type { TodayChange } from "@lib/wealth/liquidityGroups"
import NetWorthToday from "../NetWorthToday"

const mockHideValues = jest.fn<boolean, []>()
jest.mock("@hooks/usePrivacyMode", () => ({
  usePrivacyMode: () => ({ hideValues: mockHideValues() }),
}))

const change = (overrides: Partial<TodayChange> = {}): TodayChange => ({
  totalValue: 100_260,
  totalGainOnDay: 260,
  flowsOnDay: 0,
  flowsInOnDay: 0,
  flowsOutOnDay: 0,
  standaloneCompositeValue: 0,
  ...overrides,
})

const renderToday = (c: TodayChange): void => {
  render(<NetWorthToday change={c} symbol="$" />)
}

describe("NetWorthToday", () => {
  beforeEach(() => mockHideValues.mockReturnValue(false))

  it("shows the market's move against yesterday's total", () => {
    renderToday(change())
    expect(screen.getByTestId("net-worth-today")).toHaveTextContent(
      /^Today\s*\+\$260\s*\(\+0\.26%\)$/,
    )
  })

  it.each([
    ["accounts outside the portfolios", 30_000],
    ["such accounts of no known value", null],
  ])("says what the percent is of with %s", (_label, value) => {
    renderToday(change({ standaloneCompositeValue: value }))
    expect(screen.getByTestId("net-worth-today")).toHaveTextContent(
      /^Today\s*\+\$260\s*\(\+0\.26% of net worth\)$/,
    )
  })

  it("shows nothing on a day nothing moved", () => {
    renderToday(change({ totalGainOnDay: 0 }))
    expect(screen.queryByTestId("net-worth-today")).not.toBeInTheDocument()
  })

  it("leaves the whole line out in hide-values mode: its sign and colour would tell", () => {
    mockHideValues.mockReturnValue(true)
    renderToday(change())
    expect(screen.queryByTestId("net-worth-today")).not.toBeInTheDocument()
  })

  it("drops the percent when there was nothing yesterday to measure it against", () => {
    // A first deposit today: yesterday's total backs out to zero.
    renderToday(
      change({
        totalValue: 5_100,
        totalGainOnDay: 100,
        flowsOnDay: 5_000,
        flowsInOnDay: 5_000,
      }),
    )
    const today = screen.getByTestId("net-worth-today")
    expect(today).toHaveTextContent(/Markets\s*\+\$100(?!\.)/)
    expect(today).not.toHaveTextContent(/%/)
  })
})

describe("NetWorthToday — the percent svc-position sends", () => {
  beforeEach(() => mockHideValues.mockReturnValue(false))

  it("shows it as sent, not one worked out against the whole total", () => {
    renderToday(change({ gainOnDayPercent: 0.42 }))
    expect(screen.getByTestId("net-worth-today")).toHaveTextContent(
      /^Today\s*\+\$260\s*\(\+0\.42%\)$/,
    )
  })

  it("shows none when it is sent as not known", () => {
    renderToday(change({ gainOnDayPercent: null }))
    expect(screen.getByTestId("net-worth-today")).toHaveTextContent(
      /^Today\s*\+\$260$/,
    )
  })
})

describe("NetWorthToday — not known", () => {
  beforeEach(() => mockHideValues.mockReturnValue(false))

  it("shows a dash for a move that is not known, and no percent", () => {
    renderToday(change({ totalValue: null, totalGainOnDay: null }))
    expect(screen.getByTestId("net-worth-today")).toHaveTextContent(
      /^Today\s*–$/,
    )
  })

  it("leaves out the percent when only the total is not known", () => {
    renderToday(change({ totalValue: null }))
    expect(screen.getByTestId("net-worth-today")).toHaveTextContent(
      /^Today\s*\+\$260$/,
    )
  })

  describe("on a day a pension was restated", () => {
    const leftOut: LeftOut[] = [
      { assetId: "a", code: "ACME", name: "Acme", reason: "NO_PRICE" },
      {
        assetId: "p",
        code: "PEN",
        name: "Pension",
        reason: "NO_COST",
        figures: ["GAIN", "CHANGE"],
      },
    ]

    it("names it beside the change, which leaves it out", () => {
      renderToday(change({ leftOut }))
      expect(screen.getByTestId("net-worth-today")).toHaveTextContent(
        /260.*without Acme and Pension$/,
      )
    })

    it("still says so when nothing else moved", () => {
      renderToday(change({ totalGainOnDay: 0, leftOut }))
      expect(screen.getByTestId("net-worth-today")).toHaveTextContent(
        /^Today\s*\$0.*without Acme and Pension$/,
      )
    })
  })

  it("names a holding with an old price, which the value counts", () => {
    renderToday(
      change({
        leftOut: [
          { assetId: "o", code: "OLD", name: "Old", reason: "NO_CHANGE" },
        ],
      }),
    )
    expect(screen.getByText("without Old")).toBeInTheDocument()
  })

  it("does not repeat what the value beside it leaves out too", () => {
    renderToday(
      change({
        leftOut: [
          { assetId: "a", code: "ACME", name: "Acme", reason: "NO_PRICE" },
        ],
      }),
    )
    expect(screen.queryByText(/without/)).not.toBeInTheDocument()
  })
})
