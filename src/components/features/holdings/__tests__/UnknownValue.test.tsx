import React from "react"
import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import type { LeftOut, MoneyValues, PriceData, Total } from "types/beancounter"
import CardView, { PositionCard } from "../CardView"
import GroupBar from "../GroupBar"
import HoldingsHeader from "../HoldingsHeader"
import { PerformanceHeatmap } from "../PerformanceHeatmap"
import Rows from "../Rows"
import SubTotal from "../SubTotal"
import SummaryView from "../SummaryView"
import { GroupBy, ValueIn } from "@components/features/holdings/GroupByOptions"
import { calculateHoldings } from "@lib/holdings/calculateHoldings"
import { leftOutOf } from "@lib/leftOut"
import { transformHoldingsToAllocationSlices } from "@lib/allocation/aggregateHoldings"
import {
  makeAsset,
  makeContract,
  makeGroupTotal,
  makePortfolio,
  makePosition,
  SGD,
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
  changeOnDayPercent: null,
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
    moneyValues,
    buckets: Object.values(ValueIn),
  })

const priced = position("PRICED", "Tech", {
  marketValue: 100,
  gainOnDay: 1,
  weight: 1,
})
const unpriced = position("UNPRICED", "Energy", NO_PRICE)
const portfolio = makePortfolio({ id: "pf-1" })
const NOTHING_KNOWN: Partial<Total> = {
  marketValue: null,
  gain: null,
  gainOnDay: null,
  unrealisedGain: null,
  weight: null,
  leftOut: [leftOutOf(unpriced)],
}
const holdings = calculateHoldings(
  makeContract([priced, unpriced], {
    portfolio,
    groupBy: GroupBy.SECTOR,
    total: {
      marketValue: 100,
      gainOnDay: 1,
      weight: 1,
      leftOut: [leftOutOf(unpriced)],
    },
    groups: {
      Tech: makeGroupTotal({ marketValue: 100, gainOnDay: 1, weight: 1 }),
      Energy: makeGroupTotal(NOTHING_KNOWN),
    },
  }),
  false,
  ValueIn.PORTFOLIO,
  GroupBy.SECTOR,
)

const pension = makePosition({
  asset: makeAsset({
    id: "PENSION",
    code: "PENSION",
    displayCode: "PENSION",
    name: "PENSION",
    sector: "Tech",
    assetCategory: { id: "POLICY", name: "Retirement Fund" },
  }),
  moneyValues: {
    marketValue: 200,
    costValue: null,
    purchases: null,
    unrealisedGain: null,
    totalGain: null,
    irr: null,
  },
  buckets: Object.values(ValueIn),
})
/** svc-position's answer when the gain of the pension is not known. */
const VALUE_WITH_PENSION: Partial<Total> = {
  marketValue: 300,
  gain: 7,
  gainOnDay: 1,
  leftOut: [
    {
      assetId: "PENSION",
      code: "PENSION",
      name: "PENSION",
      reason: "NO_COST",
      figures: ["GAIN"],
    },
  ],
}
const withPension = calculateHoldings(
  makeContract([priced, pension], {
    portfolio,
    groupBy: GroupBy.SECTOR,
    total: VALUE_WITH_PENSION,
    groups: { Tech: makeGroupTotal(VALUE_WITH_PENSION) },
  }),
  false,
  ValueIn.PORTFOLIO,
  GroupBy.SECTOR,
)

const DASH = /^–$/

describe("a holding without a value: totals show the rest and name it", () => {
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
    expect(cells[1]).toHaveTextContent("No price")
    // change, gain on the day, value, unrealised, weight, total gain
    for (const index of [2, 3, 6, 9, 11, 13]) {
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
      "No price",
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
    expect(screen.getByTitle("Today's change")).toHaveTextContent("$1.00")
    expect(screen.getByText("without UNPRICED")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Energy/ })).toHaveTextContent(
      /^Energy––––$/,
    )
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

    expect(cells[0]).toHaveTextContent("without UNPRICED")

    const total = renderGrandTotal({ holdings }).container.querySelectorAll(
      "tfoot tr:last-child td",
    )
    expect(total[0]).toHaveTextContent("without UNPRICED")
    expect(total[6]).toHaveTextContent("100")
    expect(total[11]).toHaveTextContent("100.00%")
  })

  it("in a collapsed group, whose bar carries its subtotals", () => {
    const { rerender } = render(<table />)
    const bar = (isCollapsed: boolean): React.ReactElement => (
      <table>
        <GroupBar
          groupBy="Energy"
          subTotals={holdings.holdingGroups.Energy.subTotals}
          valueIn={ValueIn.PORTFOLIO}
          isCollapsed={isCollapsed}
          onToggleCollapse={jest.fn()}
          stickyTop={0}
        />
      </table>
    )
    rerender(bar(true))
    expect(screen.getByText("without UNPRICED")).toBeInTheDocument()
    rerender(bar(false))
    expect(screen.queryByText("without UNPRICED")).not.toBeInTheDocument()
  })

  it("in the header, by the list svc-position sent", () => {
    const leftOut: LeftOut[] = [
      { assetId: "a", code: "ACME", name: "Acme", reason: "NO_PRICE" },
    ]
    const header = (totals: Partial<Total>): React.ReactElement => (
      <HoldingsHeader
        portfolio={portfolio}
        holdings={{ ...holdings, totals: { ...holdings.totals, ...totals } }}
        viewMode="table"
        onViewModeChange={jest.fn()}
      />
    )
    const { rerender } = render(header({ marketValue: 100, leftOut }))
    // Its wide and its narrow layout.
    expect(screen.getAllByText("without Acme")).toHaveLength(2)

    rerender(header({ marketValue: 100, leftOut: [] }))
    expect(screen.queryByText(/^without/)).not.toBeInTheDocument()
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
    expect(row("Tech")[5]).toHaveTextContent("100.0%")
    expect(row("Energy")[5]).toHaveTextContent(DASH)
    expect(row("Total")[1]).toHaveTextContent("$100.00")
    expect(row("Total")[0]).toHaveTextContent("without UNPRICED")
    expect(
      within(
        screen.getByRole("region", { name: "Portfolio figures" }),
      ).getByText("without UNPRICED"),
    ).toBeInTheDocument()
  })

  it("in the heat map, which names what it cannot draw", () => {
    render(
      <PerformanceHeatmap
        holdingGroups={holdings.holdingGroups}
        valueIn="PORTFOLIO"
        totals={holdings.viewTotals}
        portfolio={portfolio}
      />,
    )
    expect(screen.getByTestId("heatmap-tile-assets-PRICED")).toBeInTheDocument()
    expect(screen.getByTestId("heatmap-tile-assets-PRICED").title).toContain(
      "Weight: 100",
    )
    expect(
      screen.queryByTestId("heatmap-tile-assets-UNPRICED"),
    ).not.toBeInTheDocument()
    expect(
      screen.getByText("Value not known, so not drawn: UNPRICED"),
    ).toBeInTheDocument()
    expect(screen.getByText(/^Total:/)).toHaveTextContent(
      /100.*without UNPRICED/,
    )
  })
})

describe("a holding sold and hidden that the total counts", () => {
  const NOTE = "incl. 1 sold holding"
  const sold = {
    ...position("SOLD", "Tech", {
      marketValue: 0,
      purchases: 700,
      sales: 900,
      totalGain: 200,
    }),
    quantityValues: { ...priced.quantityValues, total: 0 },
  }
  const holdingsWith = (hideEmpty: boolean): typeof holdings =>
    calculateHoldings(
      makeContract([priced, sold], {
        portfolio,
        groupBy: GroupBy.SECTOR,
        total: { marketValue: 100, gain: 200 },
        groups: { Tech: makeGroupTotal({ marketValue: 100 }) },
      }),
      hideEmpty,
      ValueIn.PORTFOLIO,
      GroupBy.SECTOR,
    )
  const summaryOf = (hideEmpty: boolean): React.ReactElement => (
    <SummaryView
      holdings={holdingsWith(hideEmpty)}
      allocationData={transformHoldingsToAllocationSlices(
        holdingsWith(hideEmpty),
        ValueIn.PORTFOLIO,
      )}
      groupBy={GroupBy.SECTOR as never}
    />
  )

  it("is said at the total of the table", () => {
    const { unmount } = renderGrandTotal({ holdings: holdingsWith(true) })
    expect(screen.getByText(NOTE)).toBeInTheDocument()
    unmount()
    renderGrandTotal({ holdings: holdingsWith(false) })
    expect(screen.queryByText(/^incl/)).not.toBeInTheDocument()
  })

  it("is said over the cards", () => {
    render(
      <CardView
        holdings={holdingsWith(true)}
        portfolio={portfolio}
        valueIn="PORTFOLIO"
      />,
    )
    expect(screen.getByText(NOTE)).toBeInTheDocument()
  })

  it("is said in the summary, at its total until a group is left out", async () => {
    render(summaryOf(true))
    expect(screen.getAllByText(NOTE)).toHaveLength(2)
    await userEvent.click(screen.getByRole("button", { name: "Tech" }))
    expect(screen.getAllByText(NOTE)).toHaveLength(1)
  })
})

describe("a pension with no contributions recorded: the gain leaves it out", () => {
  const NOTE = "without PENSION"

  it("in its row and on its card, which say why", () => {
    const why = "Gain not known: no contributions recorded"
    const { unmount } = render(
      <table>
        <Rows
          portfolio={portfolio}
          groupBy="Tech"
          holdingGroup={withPension.holdingGroups.Tech}
          valueIn={ValueIn.PORTFOLIO}
          onColumnsChange={jest.fn()}
        />
      </table>,
    )
    expect(screen.getAllByText(why)).toHaveLength(1)
    unmount()

    render(
      <PositionCard
        position={pension}
        portfolio={portfolio}
        valueIn="PORTFOLIO"
        sourceCurrency={USD}
      />,
    )
    expect(screen.getByText(why)).toBeInTheDocument()
  })

  it("beside the gain in the totals of the table, not beside the value", () => {
    const { container } = render(
      <table>
        <SubTotal
          groupBy="Tech"
          subTotals={withPension.holdingGroups.Tech.subTotals}
          valueIn={ValueIn.PORTFOLIO}
          positionCount={2}
        />
      </table>,
    )
    const cells = container.querySelectorAll(".holding-footer td")
    expect(cells[0]).not.toHaveTextContent("without")
    expect(cells[6]).toHaveTextContent("300")
    expect(cells[13]).toHaveTextContent(NOTE)

    const total = renderGrandTotal({
      holdings: withPension,
    }).container.querySelectorAll("tfoot tr:last-child td")
    expect(total[0]).not.toHaveTextContent("without")
    expect(total[total.length - 1]).toHaveTextContent(NOTE)
  })

  it("beside the gain over the cards", () => {
    render(
      <CardView
        holdings={withPension}
        portfolio={portfolio}
        valueIn="PORTFOLIO"
      />,
    )
    expect(screen.getByText(NOTE).previousElementSibling).toHaveAttribute(
      "title",
      "Net Gain",
    )
  })

  it("beside the gain in the header", () => {
    const leftOut: LeftOut[] = [
      { assetId: "p", code: "P", name: "PENSION", reason: "NO_COST" },
    ]
    render(
      <HoldingsHeader
        portfolio={portfolio}
        holdings={{
          ...withPension,
          totals: { ...withPension.totals, marketValue: 300, gain: 7, leftOut },
        }}
        viewMode="table"
        onViewModeChange={jest.fn()}
      />,
    )
    const notes = screen.getAllByText(NOTE)
    expect(notes).toHaveLength(2)
    for (const note of notes) {
      expect(note.parentElement).toHaveTextContent("7.00")
    }
  })

  it("beside the gain in the summary, whose groups and total are of the value", () => {
    render(
      <SummaryView
        holdings={withPension}
        allocationData={transformHoldingsToAllocationSlices(
          withPension,
          ValueIn.PORTFOLIO,
        )}
        groupBy={GroupBy.SECTOR as never}
      />,
    )
    expect(screen.getByText(NOTE).closest("div")).toHaveTextContent("Net Gain")
  })

  it("under the heat map, whose tiles show gains", () => {
    render(
      <PerformanceHeatmap
        holdingGroups={withPension.holdingGroups}
        groupTotals={{ SECTOR: { Tech: makeGroupTotal(VALUE_WITH_PENSION) } }}
        valueIn="PORTFOLIO"
        totals={withPension.viewTotals}
        portfolio={portfolio}
      />,
    )
    expect(screen.getByText(/^Total:/)).not.toHaveTextContent("without")
    expect(screen.getByText(NOTE).parentElement).toHaveTextContent(
      "Gain and return without PENSION",
    )
  })
})

describe("a pension restated today: the change on the day leaves it out", () => {
  const NOTE = "without PENSION"
  const cash = makePosition({
    asset: makeAsset({
      id: "CASH",
      code: "CASH",
      name: "CASH",
      sector: "Cash",
      assetCategory: { id: "CASH", name: "Cash" },
    }),
    moneyValues: { marketValue: 50, gainOnDay: 0 },
    buckets: Object.values(ValueIn),
  })
  const restated = {
    ...pension,
    moneyValues: Object.fromEntries(
      Object.values(ValueIn).map((view) => [
        view,
        {
          ...pension.moneyValues[view],
          gainOnDay: null,
          changeOnDayPercent: null,
          // The price of a balance does not move: 1 yesterday, 1 today.
          priceData: {
            ...pension.moneyValues[view].priceData,
            changePercent: 0,
          },
        },
      ]),
    ) as typeof pension.moneyValues,
  }
  const leftOut: LeftOut[] = [
    {
      assetId: "PENSION",
      code: "PENSION",
      name: "PENSION",
      reason: "NO_COST",
      figures: ["GAIN", "CHANGE"],
    },
  ]
  const groups = {
    bySector: {
      Tech: makeGroupTotal({ marketValue: 300, gainOnDay: 1, leftOut }),
      Cash: makeGroupTotal({ marketValue: 50 }),
    },
    byClass: {
      Equity: makeGroupTotal({ marketValue: 100, gainOnDay: 1 }),
      "Retirement Fund": makeGroupTotal({
        marketValue: 200,
        gainOnDay: null,
        leftOut,
      }),
      Cash: makeGroupTotal({ marketValue: 50 }),
    },
  }
  const grouped = (groupBy: GroupBy): ReturnType<typeof calculateHoldings> =>
    calculateHoldings(
      makeContract([priced, restated, cash], {
        portfolio,
        groupBy,
        total: { marketValue: 350, gainOnDay: 1, leftOut },
        groups: groupBy === GroupBy.SECTOR ? groups.bySector : groups.byClass,
      }),
      false,
      ValueIn.PORTFOLIO,
      groupBy,
    )
  const today = grouped(GroupBy.SECTOR)

  it("in its row and in its tile, whose price did not move but whose balance did", () => {
    const { container, unmount } = render(
      <table>
        <Rows
          portfolio={portfolio}
          groupBy="Tech"
          holdingGroup={{ ...today.holdingGroups.Tech, positions: [restated] }}
          valueIn={ValueIn.PORTFOLIO}
          onColumnsChange={jest.fn()}
        />
      </table>,
    )
    expect(
      container.querySelectorAll("tbody tr:first-child td")[2],
    ).toHaveTextContent(DASH)
    unmount()

    render(
      <PerformanceHeatmap
        holdingGroups={today.holdingGroups}
        valueIn="PORTFOLIO"
        totals={today.viewTotals}
        portfolio={portfolio}
      />,
    )
    expect(screen.getByTestId("heatmap-tile-assets-PENSION").title).toMatch(
      /Daily Gain: –/,
    )
  })

  it("over the cards", () => {
    render(
      <CardView holdings={today} portfolio={portfolio} valueIn="PORTFOLIO" />,
    )
    const change = screen.getByTitle("Today's change")
    expect(change).toHaveTextContent("$1.00")
    expect(change.nextElementSibling).toHaveTextContent(NOTE)
  })

  it("in the subtotal and the grand total of the table", () => {
    const { container } = render(
      <table>
        <SubTotal
          groupBy="Tech"
          subTotals={today.holdingGroups.Tech.subTotals}
          valueIn={ValueIn.PORTFOLIO}
          positionCount={2}
        />
      </table>,
    )
    // The change is the second figure on a phone and the third elsewhere.
    const cells = container.querySelectorAll(".holding-footer td")
    const total = renderGrandTotal({
      holdings: today,
    }).container.querySelectorAll("tfoot tr:last-child td")
    for (const cell of [cells[2], cells[3], total[2], total[3]]) {
      expect(cell).toHaveTextContent(/1.*without PENSION/)
    }
  })

  it("in the summary, and in its total of the groups chosen", async () => {
    const byClass = grouped(GroupBy.ASSET_CLASS)
    render(
      <SummaryView
        holdings={byClass}
        allocationData={transformHoldingsToAllocationSlices(
          byClass,
          ValueIn.PORTFOLIO,
        )}
        groupBy={GroupBy.ASSET_CLASS as never}
      />,
    )
    expect(
      screen.getByText("Gain on Day", { selector: "dt" }).nextElementSibling,
    ).toHaveTextContent(/\$1\.00.*without PENSION/)

    const change = (): HTMLElement =>
      within(screen.getByRole("row", { name: /Total/ })).getAllByRole("cell")[2]
    expect(change()).toHaveTextContent(/\$1\.00.*without PENSION/)
    // Cash says nothing of a change that is not known.
    await userEvent.click(screen.getByRole("button", { name: "Equity" }))
    expect(change()).toHaveTextContent(/^–/)
    await userEvent.click(
      screen.getByRole("button", { name: "Retirement Fund" }),
    )
    expect(change()).toHaveTextContent("$0.00")
    expect(change()).not.toHaveTextContent("without")
  })
})

describe("a listed share with an older price: svc-position's change on the day", () => {
  const old = position("OLD", "Tech", { marketValue: 300, gainOnDay: null })
  const total: Partial<Total> = {
    marketValue: 400,
    gainOnDay: 708.48,
    gainOnDayValue: 100,
    leftOut: [
      {
        assetId: "OLD",
        code: "OLD",
        name: "OLD",
        reason: "NO_CHANGE",
        figures: ["CHANGE"],
      },
    ],
  }
  const today = calculateHoldings(
    makeContract([priced, old], {
      portfolio,
      groupBy: GroupBy.SECTOR,
      total,
      groups: { Tech: makeGroupTotal({ ...total, gainOnDay: 1 }) },
    }),
    false,
    ValueIn.PORTFOLIO,
    GroupBy.SECTOR,
  )

  it("is shown over the cards, naming the share", () => {
    render(
      <CardView holdings={today} portfolio={portfolio} valueIn="PORTFOLIO" />,
    )
    const change = screen.getByTitle("Today's change")
    expect(change).toHaveTextContent("$708.48")
    expect(change.nextElementSibling).toHaveTextContent("without OLD")
  })

  it("is shown in the grand total of the table", () => {
    const cells = renderGrandTotal({
      holdings: today,
    }).container.querySelectorAll("tfoot tr:last-child td")
    expect(cells[3]).toHaveTextContent(/708\.48.*without OLD/)
  })

  it("is shown twice in the summary: on top and under all the groups", () => {
    render(
      <SummaryView
        holdings={today}
        allocationData={transformHoldingsToAllocationSlices(
          today,
          ValueIn.PORTFOLIO,
        )}
        groupBy={GroupBy.SECTOR as never}
      />,
    )
    expect(
      screen.getByText("Gain on Day", { selector: "dt" }).nextElementSibling,
    ).toHaveTextContent(/\$708\.48.*without OLD/)
    expect(
      within(screen.getByRole("row", { name: /Total/ })).getAllByRole(
        "cell",
      )[2],
    ).toHaveTextContent(/\$708\.48.*without OLD/)
  })

  it("leaves the share out of its group on the heat map", () => {
    render(
      <PerformanceHeatmap
        holdingGroups={today.holdingGroups}
        groupTotals={{
          SECTOR: {
            Tech: makeGroupTotal({
              ...total,
              gainOnDay: 1,
              gainOnDayPercent: 1,
            }),
          },
        }}
        valueIn="PORTFOLIO"
        totals={today.viewTotals}
        portfolio={portfolio}
        viewByGroup
      />,
    )
    expect(screen.getByTestId("heatmap-chip-groups-Tech")).toHaveTextContent(
      /1\.0/,
    )
  })
})

describe("trade values in several currencies are never added up", () => {
  // Each worth 100 of its own currency; together 220 Singapore dollars.
  const inTotal = { currency: SGD, marketValue: 220, gainOnDay: 22 }
  const held = (code: string): ReturnType<typeof position> =>
    position(code, "Tech", { marketValue: 100, gainOnDay: 0 })
  const inBase = makePortfolio({ base: SGD, currency: SGD })
  const mixed = calculateHoldings(
    makeContract([held("A"), held("B")], {
      portfolio: inBase,
      isMixedCurrencies: true,
      groupBy: GroupBy.SECTOR,
      total: inTotal,
      groups: { Tech: makeGroupTotal(inTotal) },
    }),
    false,
    ValueIn.TRADE,
    GroupBy.SECTOR,
  )

  it("in the table: base values, said to be", () => {
    const { container } = render(
      <table>
        <GroupBar
          groupBy="Tech"
          subTotals={mixed.holdingGroups.Tech.subTotals}
          valueIn={ValueIn.TRADE}
          isCollapsed
          onToggleCollapse={jest.fn()}
          stickyTop={0}
        />
        <SubTotal
          groupBy="Tech"
          subTotals={mixed.holdingGroups.Tech.subTotals}
          valueIn={ValueIn.TRADE}
          positionCount={2}
        />
      </table>,
    )
    const [bar, , footer] = container.querySelectorAll("tr")
    expect(bar).toHaveTextContent(/TechSGD.*220/)
    expect(footer).toHaveTextContent(/Sub Total - SGD.*220/)

    const total = renderGrandTotal({ holdings: mixed, valueIn: ValueIn.TRADE })
    expect(total.container.querySelector("tfoot")).toHaveTextContent(
      /Value in SGD.*220/,
    )
  })

  it("in the summary, its groups and their total", () => {
    render(
      <SummaryView
        holdings={mixed}
        allocationData={transformHoldingsToAllocationSlices(
          mixed,
          ValueIn.TRADE,
        )}
        groupBy={GroupBy.SECTOR as never}
      />,
    )
    expect(
      screen.getByText("Market Value", { selector: "dt" }).nextElementSibling,
    ).toHaveTextContent(/220\.00.*SGD/)
    for (const name of [/^Tech/, /^Total/]) {
      const cells = within(screen.getByRole("row", { name })).getAllByRole(
        "cell",
      )
      expect(cells[1]).toHaveTextContent("220.00")
      expect(cells[2]).toHaveTextContent("22.00")
    }
  })

  it("over the cards", () => {
    render(<CardView holdings={mixed} portfolio={inBase} valueIn="TRADE" />)
    expect(screen.getByText(/SGD · 2 holdings/)).toBeInTheDocument()
    expect(screen.getByTitle("Today's change")).toHaveTextContent("22.00")
  })

  it("under the heat map", () => {
    render(
      <PerformanceHeatmap
        holdingGroups={mixed.holdingGroups}
        valueIn={mixed.totalsIn}
        totals={mixed.viewTotals}
        portfolio={inBase}
      />,
    )
    expect(screen.getByText(/^Total:/)).toHaveTextContent("Total: SGD 220.00")
  })
})
