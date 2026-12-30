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
    // Yesterday 100,000; markets +260 today, no cash moved.
    netWorth: makeNetWorth({
      totalValue: 100_260,
      gainOnDay: 260,
      monthChange: 18420,
      leftOut: [
        { assetId: "a", code: "ACME", name: "Acme", reason: "NO_PRICE" },
        {
          assetId: "p",
          code: "PEN",
          name: "Pension",
          reason: "NO_COST",
          figures: ["GAIN", "CHANGE"],
        },
      ],
    }),
    failed: false,
    symbol: "$",
    holdingsHref: "/holdings",
  }),
}))

describe("HomeWealthPanel", () => {
  it("shows today's move as the wealth page does, ahead of the 30-day move", () => {
    render(<HomeWealthPanel items={[]} onOpen={jest.fn()} />)

    const today = screen.getByTestId("net-worth-today")
    expect(today).toHaveTextContent(
      /^Today\s*\+\$260\s*\(\+0\.26%\)without Acme and Pension$/,
    )
    expect(screen.getByTestId("home-change")).toHaveTextContent(/Up.*\$18,420/)
    expect(
      today.compareDocumentPosition(screen.getByTestId("home-change")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it("names what the total leaves out", () => {
    render(<HomeWealthPanel items={[]} onOpen={jest.fn()} />)
    expect(screen.getByText("without Acme").closest("a")).toBeNull()
  })
})
