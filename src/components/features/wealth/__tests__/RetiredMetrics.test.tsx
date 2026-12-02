import React from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import RetiredMetrics from "../RetiredMetrics"
import {
  type RetiredBasis,
  phaseRetiredBasis,
} from "@lib/independence/retiredBasis"
import { makeDrawStatus } from "@test-fixtures/independence"
import { usePrivacyMode } from "@hooks/usePrivacyMode"
import type {
  MonteCarloResult,
  RetirementProjection,
  YearlyPercentileBand,
} from "types/independence"

jest.mock("@hooks/usePrivacyMode", () => ({
  usePrivacyMode: jest.fn(() => ({ hideValues: false })),
}))

// Retired at 66 on a $1m liquid pot; plan draws $40k a year from it.
const projection = {
  liquidAssets: 1_000_000,
  currency: "NZD",
  yearlyProjections: [{ year: 2026, withdrawals: 40_000 }],
  planInputs: { currentAge: 66, retirementAge: 65, lifeExpectancy: 95 },
} as unknown as RetirementProjection

const band = (age: number, p10: number, p50: number): YearlyPercentileBand => ({
  year: 2026 + (age - 66),
  age,
  p5: p10,
  p10,
  p25: p50,
  p50,
  p75: p50,
  p90: p50,
  p95: p50,
})

const monteCarlo = {
  successRate: 87.4,
  yearlyBands: [band(66, 900_000, 1_000_000), band(88, 0, 400_000)],
} as unknown as MonteCarloResult

// A journey's basis: the same figures, with svc-retire's draw verdict.
const journeyBasis = (
  drawStatus: RetiredBasis["drawStatus"] = makeDrawStatus(),
): RetiredBasis => ({ ...phaseRetiredBasis(projection), drawStatus })

const renderCards = (
  overrides: Partial<React.ComponentProps<typeof RetiredMetrics>> = {},
): void => {
  render(
    <RetiredMetrics
      basis={phaseRetiredBasis(projection)}
      drawnLastMonth={3_500}
      drawnLastYear={44_000}
      monteCarlo={monteCarlo}
      monteCarloLoading={false}
      monteCarloUnavailable={false}
      currencySymbol="$"
      spend={null}
      spendUnavailable={false}
      spendOtherCurrency={null}
      onLogSpend={jest.fn()}
      {...overrides}
    />,
  )
}

describe("RetiredMetrics", () => {
  describe("spend against budget, as svc-retire judges it", () => {
    it("shows spend as a whole percent of budget over the recorded months", () => {
      renderCards({
        basis: journeyBasis(makeDrawStatus({ percentOfBudget: 91.6 })),
      })
      expect(screen.getByText("Spend This Year")).toBeInTheDocument()
      expect(screen.getByText("92%")).toBeInTheDocument()
      expect(screen.getByText("of budget")).toBeInTheDocument()
      expect(screen.getByText("3 months recorded")).toBeInTheDocument()
      expect(screen.queryByText(/of year gone/)).not.toBeInTheDocument()
    })

    it("names the month it counts from when that is not January", () => {
      renderCards({
        basis: journeyBasis(makeDrawStatus({ fromMonth: "2026-10" })),
      })
      expect(screen.getByText("Spend Since Oct")).toBeInTheDocument()
      expect(screen.queryByText("Spend This Year")).not.toBeInTheDocument()
    })

    it("says one month in the singular", () => {
      renderCards({
        basis: journeyBasis(makeDrawStatus({ monthsRecorded: 1 })),
      })
      expect(screen.getByText("1 month recorded")).toBeInTheDocument()
    })

    it.each([
      ["UNDER", "Under plan", "text-wealth-600"],
      ["ON_TRACK", "On track", "text-gain"],
      ["OVER", "Over plan", "text-loss"],
    ] as const)("says %s in words: %s", (band, words, colour) => {
      renderCards({ basis: journeyBasis(makeDrawStatus({ band })) })
      expect(screen.getByText(words)).toHaveClass(colour)
    })

    it("shows a dash, not 0%, when svc-retire has yet to send a percent", () => {
      renderCards({
        basis: journeyBasis(
          makeDrawStatus({ percentOfBudget: undefined, band: "ON_TRACK" }),
        ),
      })
      expect(screen.queryByText(/^0%$/)).not.toBeInTheDocument()
      expect(screen.queryByText("of budget")).not.toBeInTheDocument()
      expect(screen.getByText("—")).toBeInTheDocument()
    })

    it("says since when nothing was recorded", () => {
      renderCards({
        basis: journeyBasis(
          makeDrawStatus({
            band: "NONE",
            fromMonth: "2026-03",
            monthsRecorded: 0,
            percentOfBudget: 75,
          }),
        ),
      })
      expect(screen.getByText("Spend Since Mar")).toBeInTheDocument()
      expect(
        screen.getByText("No spend recorded since Mar"),
      ).toBeInTheDocument()
      expect(screen.queryByText("75%")).not.toBeInTheDocument()
      expect(screen.queryByText("On track")).not.toBeInTheDocument()
    })

    it("says nothing is planned when spend is recorded against no planned draw", () => {
      renderCards({
        basis: journeyBasis(
          makeDrawStatus({
            band: "NONE",
            monthsRecorded: 2,
            percentOfBudget: 0,
          }),
        ),
      })
      expect(screen.getByText("No planned draw this year")).toBeInTheDocument()
      expect(screen.queryByText(/No spend recorded/)).not.toBeInTheDocument()
    })

    it("gives no verdict when svc-retire sent none", () => {
      renderCards({ basis: journeyBasis(null) })
      expect(screen.getByText("Spend This Year")).toBeInTheDocument()
      expect(screen.queryByText(/of budget/)).not.toBeInTheDocument()
      for (const words of ["Under plan", "On track", "Over plan"]) {
        expect(screen.queryByText(words)).not.toBeInTheDocument()
      }
    })

    it("says a lone phase has no draw status: that needs a journey", () => {
      renderCards()
      expect(
        screen.getByText("Draw status needs a journey"),
      ).toBeInTheDocument()
      expect(screen.queryByText(/of budget/)).not.toBeInTheDocument()
    })

    it("no longer shows a withdrawal rate worked out in the browser", () => {
      renderCards({ basis: journeyBasis() })
      expect(screen.queryByText("Withdrawal Rate")).not.toBeInTheDocument()
      expect(screen.queryByText("4.4%")).not.toBeInTheDocument()
    })

    it("hides the verdict in privacy mode", () => {
      ;(usePrivacyMode as jest.Mock).mockReturnValueOnce({ hideValues: true })
      renderCards({ basis: journeyBasis(makeDrawStatus({ band: "OVER" })) })
      expect(screen.queryByText("92%")).not.toBeInTheDocument()
      expect(screen.queryByText("Over plan")).not.toBeInTheDocument()
      expect(screen.queryByText(/months recorded/)).not.toBeInTheDocument()
      expect(screen.getAllByText("****").length).toBeGreaterThan(0)
    })
  })

  describe("when the planned draw is unknown", () => {
    const unknownPlan = {
      ...phaseRetiredBasis(projection),
      plannedAnnualDraw: undefined,
    }

    it("shows what was drawn without a plan of nothing beside it", () => {
      renderCards({ basis: unknownPlan })
      expect(screen.getByText("$44,000")).toBeInTheDocument()
      expect(screen.queryByText("/ $0")).toBeNull()
    })
  })

  it("compares the last 12 months' draw with the year's plan", () => {
    renderCards()
    expect(screen.getByText("Drawn vs Plan")).toBeInTheDocument()
    expect(screen.getByText("$44,000")).toBeInTheDocument()
    expect(screen.getByText("/ $40,000")).toBeInTheDocument()
    expect(
      screen.getByText("Last 30 days: $3,500 of $3,333"),
    ).toBeInTheDocument()
  })

  it("does not show a pass-fail success rate", () => {
    renderCards()
    expect(screen.queryByText("Plan Success")).not.toBeInTheDocument()
    expect(screen.queryByText("87%")).not.toBeInTheDocument()
  })

  it("shows the age the money lasts to on the median and bad-case paths", () => {
    renderCards()
    expect(screen.getByText("Money Lasts To")).toBeInTheDocument()
    expect(screen.getByText("95+")).toBeInTheDocument()
    expect(
      screen.getByText("If things go badly: runs out at age 88"),
    ).toBeInTheDocument()
  })

  it("says the money still lasts past life expectancy when even the bad case never runs out", () => {
    renderCards({
      monteCarlo: {
        ...monteCarlo,
        yearlyBands: [band(66, 900_000, 1_000_000), band(95, 100_000, 400_000)],
      },
    })
    expect(
      screen.getByText("If things go badly: still lasts past age 95"),
    ).toBeInTheDocument()
  })

  it("says the simulation is running while it has no result", () => {
    renderCards({ monteCarlo: null, monteCarloLoading: true })
    expect(screen.getByText("Simulating…")).toBeInTheDocument()
  })

  it("says the simulation is unavailable when it failed", () => {
    renderCards({ monteCarlo: null, monteCarloUnavailable: true })
    expect(screen.getByText("Simulation unavailable")).toBeInTheDocument()
  })

  describe("with recorded spend", () => {
    // 3 months recorded: 10,500 spent against a 9,000 budget.
    const spend = {
      monthsEntered: 3,
      monthsEstimated: 0,
      actual: 10_500,
      budget: 9_000,
    }

    it("compares recorded spend with budget instead of investment sales", () => {
      renderCards({ spend })
      expect(screen.getByText("Spend vs Budget")).toBeInTheDocument()
      expect(screen.queryByText("Drawn vs Plan")).not.toBeInTheDocument()
      expect(screen.getByText("$10,500")).toBeInTheDocument()
      expect(screen.getByText("/ $9,000")).toBeInTheDocument()
      expect(screen.getByText("3 months recorded")).toBeInTheDocument()
    })

    it("says how many recorded months are estimates", () => {
      renderCards({ spend: { ...spend, monthsEstimated: 1 } })
      expect(
        screen.getByText("3 months recorded (1 estimated)"),
      ).toBeInTheDocument()
    })
  })

  it("says when the spend log could not be loaded", () => {
    renderCards({ spendUnavailable: true })
    expect(
      screen.getByText("Spend log unavailable — showing investment sales"),
    ).toBeInTheDocument()
  })

  it("says why spend logged in another currency is not compared", () => {
    renderCards({ spendOtherCurrency: "SGD" })
    expect(
      screen.getByText("Spend is logged in SGD — showing investment sales"),
    ).toBeInTheDocument()
  })

  it("opens the spend log from the card", () => {
    const onLogSpend = jest.fn()
    renderCards({ onLogSpend })
    fireEvent.click(screen.getByRole("button", { name: "Log spend" }))
    expect(onLogSpend).toHaveBeenCalled()
  })
})
