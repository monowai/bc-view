import React from "react"
import { render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import { makeNetWorth } from "@test-fixtures/portfolio"
import HomeWealthPanel from "../HomeWealthPanel"

jest.mock("@components/features/independence/useSettlePayslip", () => ({
  useSettlePayslip: () => ({ settle: jest.fn(), settling: false }),
}))

jest.mock("@hooks/usePrivacyMode", () => ({
  usePrivacyMode: () => ({ hideValues: false, toggleHideValues: jest.fn() }),
}))

jest.mock("../useHomeWealth", () => ({
  useHomeWealth: () => ({
    netWorth: makeNetWorth({
      gainOnDay: 1200,
      flowsOnDay: -200,
      monthChange: 18420,
    }),
    failed: false,
    symbol: "$",
    holdingsHref: "/holdings",
  }),
}))

describe("HomeWealthPanel", () => {
  it("shows today's move ahead of the 30-day move", () => {
    render(<HomeWealthPanel items={[]} onOpen={jest.fn()} />)

    const today = screen.getByTestId("home-day-change")
    expect(today).toHaveTextContent("Up ▲ $1,000")
    expect(today).toHaveClass("text-gain")
    expect(today.parentElement).toHaveTextContent(/^Today Up ▲ \$1,000$/)
    expect(screen.getByTestId("home-change")).toHaveTextContent(/Up.*\$18,420/)
  })
})
