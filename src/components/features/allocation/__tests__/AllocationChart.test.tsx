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
