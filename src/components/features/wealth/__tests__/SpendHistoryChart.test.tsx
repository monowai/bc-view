import React from "react"
import { fireEvent, render, screen, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import SpendHistoryChart from "../SpendHistoryChart"
import type { SpendMonthCategory, SpendMonthSummary } from "types/independence"
import { makeSpendMonthSummary } from "@test-fixtures/independence"

jest.mock("recharts", () => {
  const Named = ({ name }: { name?: string }): React.ReactElement => (
    <div data-testid="series">{name}</div>
  )
  const Pass = ({
    children,
  }: {
    children?: React.ReactNode
  }): React.ReactElement => <div>{children}</div>
  return {
    ResponsiveContainer: Pass,
    ComposedChart: Pass,
    Bar: ({
      name,
      children,
    }: {
      name?: string
      children?: React.ReactNode
    }): React.ReactElement => (
      <div data-testid="series">
        {name}
        {children}
      </div>
    ),
    Cell: ({ fillOpacity }: { fillOpacity?: number }): React.ReactElement => (
      <span data-testid="cell" data-opacity={fillOpacity} />
    ),
    Line: Named,
    XAxis: () => <div />,
    YAxis: () => <div />,
    CartesianGrid: () => <div />,
    Tooltip: () => <div />,
  }
})

const category = (
  categoryLabelId: string,
  categoryName: string,
  actual: number,
  estimated = false,
): SpendMonthCategory => ({
  categoryLabelId,
  categoryName,
  actual,
  budget: null,
  estimated,
  typed: actual,
  cardTotal: null,
})

const sheets: SpendMonthSummary[] = [
  makeSpendMonthSummary({
    month: "2026-11",
    actual: 3000,
    budget: 3000,
    variance: 0,
    band: "ON_BUDGET",
    categories: [category("housing", "Housing", 3000)],
  }),
  makeSpendMonthSummary({
    month: "2026-10",
    actual: 4500,
    budget: 4200,
    variance: -300,
    band: "OVER",
    categories: [
      category("housing", "Housing", 3400),
      category("food", "Food", 1100),
    ],
  }),
]
const months = ["2026-10", "2026-11"]

const renderChart = (s: SpendMonthSummary[] = sheets): void => {
  render(<SpendHistoryChart sheets={s} months={months} currencySymbol="S$" />)
}

describe("SpendHistoryChart", () => {
  it("stacks a bar per category and draws a budget line", () => {
    renderChart()
    const drawn = screen.getAllByTestId("series").map((s) => s.textContent)
    expect(drawn).toEqual(["Housing", "Food", "Budget"])
  })

  it("names every series in a legend", () => {
    renderChart()
    const legend = screen.getByRole("list", { name: "Legend" })
    expect(within(legend).getByText("Housing")).toBeInTheDocument()
    expect(within(legend).getByText("Food")).toBeInTheDocument()
    expect(within(legend).getByText("Budget")).toBeInTheDocument()
    expect(within(legend).queryByText("Projected")).not.toBeInTheDocument()
  })

  it("shows the months as a table on request", () => {
    renderChart()
    fireEvent.click(screen.getByRole("button", { name: "Show table" }))
    const row = screen.getByRole("row", { name: /Oct 2026/ })
    expect(row).toHaveTextContent("S$4,500")
    expect(row).toHaveTextContent("S$4,200")
    expect(row).toHaveTextContent("S$300")
    expect(
      screen.queryByRole("columnheader", { name: "Projected" }),
    ).not.toBeInTheDocument()
  })

  it("sets each month against budget with svc-retire's variance, over budget positive", () => {
    renderChart([{ ...sheets[1], variance: -333 }])
    fireEvent.click(screen.getByRole("button", { name: "Show table" }))
    const row = screen.getByRole("row", { name: /Oct 2026/ })
    expect(row).toHaveTextContent("S$333")
    expect(row).not.toHaveTextContent("S$300")
  })

  it("gives each month's spend as a whole percent of its budget", () => {
    renderChart([{ ...sheets[1], percentOfBudget: 107.1 }])
    fireEvent.click(screen.getByRole("button", { name: "Show table" }))
    expect(screen.getByRole("row", { name: /Oct 2026/ })).toHaveTextContent(
      "S$300 · 107%",
    )
  })

  it("gives no percent for a month svc-retire sent none for, or with no budget", () => {
    renderChart([
      { ...sheets[0], budget: 0, percentOfBudget: 0, band: "NONE" },
      { ...sheets[1], percentOfBudget: undefined },
    ])
    fireEvent.click(screen.getByRole("button", { name: "Show table" }))
    expect(screen.getByRole("row", { name: /Oct 2026/ })).not.toHaveTextContent(
      "%",
    )
    expect(screen.getByRole("row", { name: /Nov 2026/ })).not.toHaveTextContent(
      "%",
    )
  })

  it("gives no percent beside a dash when svc-retire sent no variance", () => {
    renderChart([{ ...sheets[1], variance: undefined, percentOfBudget: 107.1 }])
    fireEvent.click(screen.getByRole("button", { name: "Show table" }))
    expect(screen.getByRole("row", { name: /Oct 2026/ })).not.toHaveTextContent(
      "%",
    )
  })

  it("draws estimated months lighter and marks them in the table", () => {
    renderChart([
      makeSpendMonthSummary({
        month: "2026-11",
        actual: 3100,
        categories: [category("housing", "Housing", 3100)],
      }),
      makeSpendMonthSummary({
        month: "2026-10",
        actual: 3000,
        estimated: true,
        categories: [category("housing", "Housing", 3000, true)],
      }),
    ])
    const opacities = screen
      .getAllByTestId("cell")
      .map((c) => c.getAttribute("data-opacity"))
    expect(opacities).toEqual(["0.4", "1"])
    expect(screen.getByText("Lighter bars are estimated")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Show table" }))
    expect(screen.getByRole("row", { name: /Oct 2026/ })).toHaveTextContent(
      "est.",
    )
    expect(screen.getByRole("row", { name: /Nov 2026/ })).not.toHaveTextContent(
      "est.",
    )
  })

  it("says so when nothing has been recorded", () => {
    renderChart([])
    expect(screen.getByText("No spend recorded yet.")).toBeInTheDocument()
    expect(screen.queryAllByTestId("series")).toHaveLength(0)
  })
})
