import React from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import WorkingMetrics from "../WorkingMetrics"
import type { WorkingBasis } from "@lib/independence/workingBasis"
import type { Currency } from "types/beancounter"

let hideValues = false
jest.mock("@hooks/usePrivacyMode", () => ({
  usePrivacyMode: () => ({ hideValues }),
}))

const usd = { code: "USD", symbol: "$" } as unknown as Currency

const basis: WorkingBasis = {
  currency: "USD",
  monthlyContribution: 2_000,
  outlook: {
    headline: {
      label: "Progress",
      value: 40,
      display: "40.0%",
      fillPercent: 40,
      byline: "of the way there",
    },
    independent: false,
    yearsToFi: 16,
    fiAge: 66,
    propertySale: { age: 82, reason: "OUT_OF_MONEY" },
    depletionAge: undefined,
    hasProperty: true,
    fiNumber: 1_000_000,
    gapToFi: 600_000,
    savingsRate: 25,
  },
}

const renderTiles = (
  invested: number,
  tileBasis: WorkingBasis = basis,
): HTMLElement =>
  render(
    <WorkingMetrics
      basis={tileBasis}
      loading={false}
      invested={invested}
      displayCurrency={usd}
      onShowInvestments={jest.fn()}
      onLogSpend={jest.fn()}
    />,
  ).container

const barWidths = (container: HTMLElement): string[] =>
  Array.from(container.querySelectorAll<HTMLElement>("[style]")).map(
    (bar) => bar.style.width,
  )

describe("WorkingMetrics — privacy mode", () => {
  afterEach(() => {
    hideValues = false
  })

  it("shows the investment progress bar and note when values are visible", () => {
    const container = renderTiles(1_000)
    expect(screen.getByText("50% of monthly target")).toBeInTheDocument()
    expect(barWidths(container)).toEqual(["50%", "40%"])
  })

  it("gives away no investment progress when values are hidden", () => {
    hideValues = true
    const container = renderTiles(1_000)
    expect(screen.queryByText(/of monthly target/)).not.toBeInTheDocument()
    expect(barWidths(container).filter((width) => width !== "0%")).toEqual([])
  })

  it("does not say the target was met when values are hidden", () => {
    hideValues = true
    renderTiles(5_000)
    expect(screen.queryByText("Target met!")).not.toBeInTheDocument()
  })

  it("does not say money was withdrawn when values are hidden", () => {
    hideValues = true
    const container = renderTiles(-500)
    expect(
      screen.queryByText("Net withdrawal (last 30 days)"),
    ).not.toBeInTheDocument()
    expect(container.querySelector(".bg-loss")).toBeNull()
  })

  it("masks every tile's figures when values are hidden", () => {
    hideValues = true
    renderTiles(1_000)
    expect(screen.getAllByText("****")).toHaveLength(6)
    expect(screen.queryByText("40.0%")).not.toBeInTheDocument()
    expect(screen.queryByText("of the way there")).not.toBeInTheDocument()
    expect(screen.queryByText("16")).not.toBeInTheDocument()
    expect(screen.queryByText("82")).not.toBeInTheDocument()
    expect(screen.queryByText("$1.00M")).not.toBeInTheDocument()
    expect(screen.queryByText("25%")).not.toBeInTheDocument()
  })
})

const withOutlook = (
  outlook: Partial<NonNullable<WorkingBasis["outlook"]>>,
): WorkingBasis => ({ ...basis, outlook: { ...basis.outlook!, ...outlook } })

describe("WorkingMetrics — property sale", () => {
  it("says why the property is sold", () => {
    renderTiles(0)
    expect(screen.getByText("To cover spending")).toBeInTheDocument()
  })

  it("says when the sale is the owner's own plan", () => {
    renderTiles(
      0,
      withOutlook({ propertySale: { age: 70, reason: "PLANNED" } }),
    )
    expect(screen.getByText("70")).toBeInTheDocument()
    expect(screen.getByText("As planned")).toBeInTheDocument()
  })

  it("does not call a sale not needed when money runs out with the property kept", () => {
    renderTiles(0, withOutlook({ propertySale: undefined, depletionAge: 74 }))
    expect(screen.getByText("Kept")).toBeInTheDocument()
    expect(screen.getByText("Money runs out at 74")).toBeInTheDocument()
    expect(screen.queryByText("Not needed")).not.toBeInTheDocument()
  })
})

describe("WorkingMetrics — progress to independence", () => {
  it("shows the FI number and the gap to it", () => {
    renderTiles(1_000)
    expect(screen.getByText("FI Number")).toBeInTheDocument()
    expect(screen.getByText("$1.00M")).toBeInTheDocument()
    expect(screen.getByText("$600K to go")).toBeInTheDocument()
  })

  it("says the number is reached once the gap is gone", () => {
    renderTiles(1_000, withOutlook({ gapToFi: -5_000 }))
    expect(screen.getByText("Reached")).toBeInTheDocument()
    expect(screen.queryByText(/to go/)).not.toBeInTheDocument()
  })

  it("shows the savings rate of working income", () => {
    renderTiles(1_000)
    expect(screen.getByText("Savings Rate")).toBeInTheDocument()
    expect(screen.getByText("25%")).toBeInTheDocument()
    expect(screen.getByText("of working income")).toBeInTheDocument()
  })

  it("shows no savings rate when nothing is saved from pay", () => {
    renderTiles(1_000, withOutlook({ savingsRate: undefined }))
    expect(screen.queryByText("25%")).not.toBeInTheDocument()
    expect(screen.getByText("Not saving from pay")).toBeInTheDocument()
  })

  it("shows the FI number as unavailable when the projection has none", () => {
    renderTiles(1_000, withOutlook({ fiNumber: undefined, gapToFi: undefined }))
    expect(screen.getByText("FI Number")).toBeInTheDocument()
    expect(screen.queryByText(/to go/)).not.toBeInTheDocument()
    expect(screen.queryByText("Reached")).not.toBeInTheDocument()
  })
})

describe("WorkingMetrics — spend", () => {
  it("offers to log spend while still working", () => {
    const onLogSpend = jest.fn()
    render(
      <WorkingMetrics
        basis={basis}
        loading={false}
        invested={0}
        displayCurrency={usd}
        onShowInvestments={jest.fn()}
        onLogSpend={onLogSpend}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: "Log spend" }))
    expect(onLogSpend).toHaveBeenCalled()
  })
})
