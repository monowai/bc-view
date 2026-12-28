import React from "react"
import { render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import CardView, { PositionCard } from "../CardView"
import Rows from "../Rows"
import SubTotal from "../SubTotal"
import SummaryView from "../SummaryView"
import { SummaryRowMobile } from "../Summary"
import { ValueIn } from "@components/features/holdings/GroupByOptions"
import {
  makeHoldingGroup,
  makeHoldings,
  makePortfolio,
  makePosition,
  USD,
} from "@test-fixtures/beancounter"
import { grandTotalHoldings, renderGrandTotal } from "./testHelpers"
import "./testSetup"

jest.mock("next/router", () => ({
  useRouter: () => ({ push: jest.fn(), query: {} }),
}))
jest.mock("@components/features/assets/useNewsAsset", () => ({
  useNewsAsset: () => ({ newsAsset: null, setNewsAsset: jest.fn() }),
}))
jest.mock("@hooks/useWatchlist", () => ({
  useWatchlist: () => ({ items: [] }),
}))

const portfolio = makePortfolio({ id: "pf-gain" })
const group = makeHoldingGroup({
  positions: [makePosition({ moneyValues: { totalGain: null } })],
  subTotals: { totalGain: null },
})
const holdings = makeHoldings({
  portfolio,
  holdingGroups: { Equity: group },
  totals: { gain: null },
  viewTotals: { totalGain: null },
})

// svc-position sends no gain when an amount had no rate to be converted at.
describe("a gain that is not known shows a dash, never zero", () => {
  it("in a holding's row", () => {
    const { container } = render(
      <table>
        <Rows
          portfolio={portfolio}
          groupBy="Equity"
          holdingGroup={group}
          valueIn={ValueIn.PORTFOLIO}
          onColumnsChange={jest.fn()}
          onPriceChart={jest.fn()}
        />
      </table>,
    )
    expect(container.querySelector("tr td:last-child")).toHaveTextContent(/^–$/)
  })

  it("in a group's subtotal", () => {
    const { container } = render(
      <table>
        <SubTotal
          groupBy="Equity"
          subTotals={group.subTotals}
          valueIn={ValueIn.PORTFOLIO}
          positionCount={2}
        />
      </table>,
    )
    expect(
      container.querySelector(".holding-footer td:last-child"),
    ).toHaveTextContent(/^–$/)
  })

  it("in the grand total", () => {
    const { container } = renderGrandTotal({
      holdings: grandTotalHoldings({ viewTotals: { totalGain: null } }),
    })
    expect(
      container.querySelector("tfoot tr:last-child td:last-child"),
    ).toHaveTextContent(/^–$/)
  })

  it("in the summary's figures", () => {
    render(
      <SummaryView
        holdings={holdings}
        allocationData={[]}
        groupBy={"Asset Classification" as never}
      />,
    )
    const figure = screen.getByText("Total Gain", { selector: "dt" })
      .nextElementSibling as HTMLElement
    expect(figure).toHaveTextContent(/^–$/)
    expect(figure).toHaveClass("text-gray-500")
  })

  it("in the summary card of a small screen", () => {
    render(<SummaryRowMobile totals={holdings.totals} currency={USD} />)
    const label = screen.getByText("Net Gain")
    expect(label.nextElementSibling).toHaveTextContent(/^–$/)
  })

  it("on a holding's card and over the cards", () => {
    render(
      <CardView
        holdings={holdings}
        portfolio={portfolio}
        valueIn="PORTFOLIO"
      />,
    )
    expect(screen.getByTitle("Total profit")).toHaveTextContent(/^–$/)
    render(
      <PositionCard
        position={group.positions[0]}
        portfolio={portfolio}
        valueIn="PORTFOLIO"
        sourceCurrency={USD}
      />,
    )
    expect(
      screen.getByText("Gain not known: what was paid in is not known")
        .previousSibling,
    ).toHaveTextContent(/^–$/)
    expect(screen.queryByText("Your Profit")).not.toBeInTheDocument()
  })
})
