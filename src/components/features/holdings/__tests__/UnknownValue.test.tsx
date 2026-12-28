import React from "react"
import { render, screen, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import type { MoneyValues, PriceData } from "types/beancounter"
import CardView, { PositionCard } from "../CardView"
import { PerformanceHeatmap } from "../PerformanceHeatmap"
import Rows from "../Rows"
import SubTotal from "../SubTotal"
import SummaryView from "../SummaryView"
import { GroupBy, ValueIn } from "@components/features/holdings/GroupByOptions"
import { calculateHoldings } from "@lib/holdings/calculateHoldings"
import { transformHoldingsToAllocationSlices } from "@lib/allocation/aggregateHoldings"
import {
  makeAsset,
  makePortfolio,
  makePosition,
  USD,
} from "@test-fixtures/beancounter"
import { renderGrandTotal } from "./testHelpers"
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

/** What svc-position sends for a holding without a price. */
const NO_PRICE: Partial<MoneyValues> = {
  marketValue: null,
  unrealisedGain: null,
  gainOnDay: null,
  totalGain: null,
  irr: null,
  weight: null,
  priceData: {
    close: null,
    previousClose: null,
    change: null,
    changePercent: null,
    priceDate: "2024-01-15",
  } as unknown as PriceData,
}

const position = (
  code: string,
  sector: string,
  moneyValues: Partial<MoneyValues>,
): ReturnType<typeof makePosition> =>
  makePosition({
    asset: makeAsset({ id: code, code, displayCode: code, name: code, sector }),
    // No weight is known when one holding's value is not.
    moneyValues: { ...moneyValues, weight: null },
    buckets: Object.values(ValueIn),
  })

const priced = position("PRICED", "Tech", { marketValue: 100, gainOnDay: 1 })
const unpriced = position("UNPRICED", "Energy", NO_PRICE)
const portfolio = makePortfolio({ id: "pf-1" })
const holdings = calculateHoldings(
  {
    portfolio,
    positions: { PRICED: priced, UNPRICED: unpriced },
    totals: {},
  } as unknown as Parameters<typeof calculateHoldings>[0],
  false,
  ValueIn.PORTFOLIO,
  GroupBy.SECTOR,
)

const DASH = /^\$?–$/

describe("a holding without a value is not known, never 0", () => {
  it("in its row, which offers no rebalance from an unknown weight", () => {
    render(
      <table>
        <Rows
          portfolio={portfolio}
          groupBy="Energy"
          holdingGroup={holdings.holdingGroups.Energy}
          valueIn={ValueIn.PORTFOLIO}
          onColumnsChange={jest.fn()}
          onWeightClick={jest.fn()}
        />
      </table>,
    )
    const cells = within(screen.getByRole("row")).getAllByRole("cell")
    // price, change, gain on the day, value, unrealised, weight, total gain
    for (const index of [1, 2, 3, 6, 9, 11, 13]) {
      expect(cells[index]).toHaveTextContent(DASH)
    }
    expect(screen.queryByTitle("Rebalance")).not.toBeInTheDocument()
  })

  it("on its card", () => {
    render(
      <PositionCard
        position={unpriced}
        portfolio={portfolio}
        valueIn="PORTFOLIO"
        sourceCurrency={USD}
      />,
    )
    expect(
      screen.getByText("Current Value").previousElementSibling,
    ).toHaveTextContent(DASH)
    expect(screen.getByText("Weight").previousElementSibling).toHaveTextContent(
      DASH,
    )
    expect(screen.getByText("Price").previousElementSibling).toHaveTextContent(
      DASH,
    )
  })

  it("in the totals over the cards, and in the group that holds it", () => {
    render(
      <CardView
        holdings={holdings}
        portfolio={portfolio}
        valueIn="PORTFOLIO"
      />,
    )
    expect(screen.getByTitle("Today's change")).toHaveTextContent(DASH)
    expect(
      screen.getByRole("button", { name: /Energy/ }),
    ).not.toHaveTextContent("0")
    expect(screen.getByRole("button", { name: /Tech/ })).toHaveTextContent(
      "100.00",
    )
  })

  it("in a subtotal and in the grand total", () => {
    const { container } = render(
      <table>
        <SubTotal
          groupBy="Energy"
          subTotals={holdings.holdingGroups.Energy.subTotals}
          valueIn={ValueIn.PORTFOLIO}
          positionCount={2}
        />
      </table>,
    )
    const cells = container.querySelectorAll(".holding-footer td")
    // gain on the day, value, unrealised gain, weight, total gain
    for (const index of [2, 6, 9, 11, 13]) {
      expect(cells[index]).toHaveTextContent(DASH)
    }

    const total = renderGrandTotal({ holdings }).container.querySelectorAll(
      "tfoot tr:last-child td",
    )
    for (const index of [2, 3, 6, 9, 11, 13]) {
      expect(total[index]).toHaveTextContent(DASH)
    }
  })

  it("in the summary: its group, the total and every share", () => {
    render(
      <SummaryView
        holdings={holdings}
        allocationData={transformHoldingsToAllocationSlices(
          holdings,
          ValueIn.PORTFOLIO,
        )}
        groupBy={GroupBy.SECTOR as never}
      />,
    )
    const row = (name: string): HTMLElement[] =>
      within(
        screen.getByRole("row", { name: new RegExp(`^${name}`) }),
      ).getAllByRole("cell")
    expect(row("Energy")[1]).toHaveTextContent(DASH)
    expect(row("Tech")[1]).toHaveTextContent("$100.00")
    expect(row("Tech")[5]).toHaveTextContent(DASH)
    expect(row("Total")[1]).toHaveTextContent(DASH)
    expect(row("Total")[5]).toHaveTextContent(DASH)
  })

  it("in the heat map, which names what it cannot draw", () => {
    render(
      <PerformanceHeatmap
        holdingGroups={holdings.holdingGroups}
        valueIn="PORTFOLIO"
        portfolio={portfolio}
        portfolioTotalValue={holdings.viewTotals.marketValue}
      />,
    )
    expect(screen.getByTestId("heatmap-tile-assets-PRICED")).toBeInTheDocument()
    expect(screen.getByTestId("heatmap-tile-assets-PRICED").title).toContain(
      "Weight: –",
    )
    expect(
      screen.queryByTestId("heatmap-tile-assets-UNPRICED"),
    ).not.toBeInTheDocument()
    expect(
      screen.getByText("Value not known, so not drawn: UNPRICED"),
    ).toBeInTheDocument()
    expect(screen.getByText(/^Total:/)).toHaveTextContent("Total: –")
  })
})
