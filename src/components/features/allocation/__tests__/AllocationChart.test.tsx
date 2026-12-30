import React from "react"
import { render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import type { LeftOut } from "types/beancounter"
import type { AllocationSlice } from "@lib/allocation/aggregateHoldings"
import AllocationChart from "../AllocationChart"

const acme: LeftOut = {
  assetId: "a",
  code: "ACME",
  name: "Acme",
  reason: "NO_PRICE",
}

const slice = (
  key: string,
  value: number | null,
  leftOut: LeftOut[] = [],
): AllocationSlice => ({
  key,
  label: key,
  value,
  percentage: null,
  color: "#000",
  gainOnDay: 0,
  irr: null,
  leftOut,
})

const slices = [
  slice("Equity", 300),
  slice("ETF", 100),
  slice("Fund", null, [acme]),
]

describe("AllocationChart with a holding that has no price", () => {
  it("totals and shares out the rest, and names it beside the total", () => {
    render(<AllocationChart data={slices} totalValue={400} />)
    expect(screen.getByText("400.00")).toBeInTheDocument()
    expect(screen.getByText("75.0%")).toBeInTheDocument()
    expect(screen.getByText("25.0%")).toBeInTheDocument()
    expect(screen.getByText("without Acme")).toBeInTheDocument()
  })

  it("does not name it when its group is left out of the total anyway", () => {
    render(
      <AllocationChart
        data={slices}
        totalValue={400}
        excludedCategories={new Set(["Fund"])}
      />,
    )
    expect(screen.queryByText("without Acme")).not.toBeInTheDocument()
  })
})

describe("AllocationChart beside the service's total", () => {
  const all = [slice("Equity", 300), slice("ETF", 100)]

  it("shows the total it is given, not the slices added up", () => {
    render(<AllocationChart data={all} totalValue={400.01} />)
    expect(screen.getByText("400.01")).toBeInTheDocument()
    expect(screen.queryByText("400.00")).not.toBeInTheDocument()
  })

  it("is no filtered total when the group left out is not among those shown", () => {
    render(
      <AllocationChart
        data={all}
        totalValue={400.01}
        excludedCategories={new Set(["Property"])}
      />,
    )
    expect(screen.getByText("Total").nextElementSibling).toHaveTextContent(
      "400.01",
    )
    expect(screen.queryByText("Full Total")).not.toBeInTheDocument()
  })

  it("adds up what is left when a group is left out, with the full total below", () => {
    render(
      <AllocationChart
        data={all}
        totalValue={400.01}
        excludedCategories={new Set(["ETF"])}
      />,
    )
    expect(
      screen.getByText("Filtered Total").nextElementSibling,
    ).toHaveTextContent("300.00")
    expect(screen.getByText("Full Total").nextElementSibling).toHaveTextContent(
      "400.01",
    )
  })
})

describe("AllocationChart with a debt that has no exchange rate", () => {
  const debt: LeftOut = {
    assetId: "n",
    code: "NZD",
    name: "NZD account",
    reason: "NO_RATE",
    debt: true,
  }
  const withDebt = [slice("Equity", 300), slice("Cash", null, [debt])]
  const note = "No total: overdrawn NZD account has no exchange rate"

  it("says why there is no total, in place of the chart", () => {
    const { container } = render(
      <AllocationChart data={withDebt} totalValue={null} />,
    )
    expect(screen.getByText("300.00")).toBeInTheDocument()
    expect(container).not.toHaveTextContent("%")
    expect(screen.getAllByText(note)).not.toHaveLength(0)
    expect(container.querySelector(".recharts-responsive-container")).toBeNull()
  })

  it("draws the others once its group is left out", () => {
    const { container } = render(
      <AllocationChart
        data={withDebt}
        totalValue={null}
        excludedCategories={new Set(["Cash"])}
      />,
    )
    expect(screen.queryByText(note)).not.toBeInTheDocument()
    expect(screen.getByText("100.0%")).toBeInTheDocument()
    expect(
      container.querySelector(".recharts-responsive-container"),
    ).not.toBeNull()
  })
})
