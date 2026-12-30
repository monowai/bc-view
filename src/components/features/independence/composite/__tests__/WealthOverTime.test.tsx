import React from "react"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import type {
  CompositeProjectionResult,
  MonteCarloResult,
} from "types/independence"
import { makePropertyChoice } from "@test-fixtures/independence"
import { fixtureMonteCarloResult } from "@components/features/independence/__fixtures__/monteCarloResult"
import {
  CompositeProjectionProvider,
  type CompositeProjectionValue,
} from "../CompositeProjectionContext"

// Recharts renders nothing measurable in JSDOM. Stub it, but keep the one
// thing this suite is about: ReferenceLine labels, which is where the chart
// makes its claims in words ("Age 61", "Target S$1.81M").
jest.mock("recharts", () => {
  const passthrough = (
    testId: string,
  ): ((props: { label?: { value?: string } }) => React.ReactElement) => {
    const Stub = ({
      label,
    }: {
      label?: { value?: string }
    }): React.ReactElement => (
      <div data-testid={testId}>{label?.value ?? ""}</div>
    )
    Stub.displayName = `Stub(${testId})`
    return Stub
  }
  return {
    ComposedChart: ({
      children,
    }: {
      children: React.ReactNode
    }): React.ReactElement => <div data-testid="chart">{children}</div>,
    Line: () => <div />,
    Area: () => <div />,
    XAxis: () => <div />,
    YAxis: () => <div />,
    CartesianGrid: () => <div />,
    Tooltip: () => <div />,
    ReferenceLine: passthrough("reference-line"),
    ReferenceArea: passthrough("reference-area"),
    ResponsiveContainer: ({
      children,
    }: {
      children: React.ReactNode
    }): React.ReactElement => <div>{children}</div>,
  }
})

jest.mock("@hooks/usePrivacyMode", () => ({
  usePrivacyMode: () => ({ hideValues: false }),
}))

import WealthOverTime from "../WealthOverTime"

const row = (age: number, endingBalance: number): never =>
  ({
    age,
    year: 2026 + (age - 61),
    endingBalance,
    startingBalance: endingBalance,
  }) as never

const projection = (
  overrides: Partial<CompositeProjectionResult> = {},
): CompositeProjectionResult =>
  ({
    asOfDate: "2026-09-18",
    displayCurrency: "SGD",
    phases: [],
    totalAssets: 0,
    liquidAssets: 500_000,
    fiNumber: 1_810_000,
    runwayYears: 30,
    isSustainable: true,
    yearlyProjections: [
      row(61, 1_000_000),
      row(62, 1_900_000),
      row(63, 2_000_000),
    ],
    warnings: [],
    ...overrides,
  }) as CompositeProjectionResult

function renderWithCtx(
  overrides: Partial<CompositeProjectionValue> = {},
): void {
  const ctx = {
    plans: [],
    phases: [],
    setPhases: jest.fn(),
    // just chosen; the projection is still in SGD
    displayCurrency: "NZD",
    setDisplayCurrency: jest.fn(),
    excludedPlanIds: new Set<string>(),
    toggleExclusion: jest.fn(),
    compositeWorkScenarioId: undefined,
    setCompositeWorkScenarioId: jest.fn(),
    refreshProjection: jest.fn(),
    currentAge: 59,
    projection: projection(),
    scenarios: undefined,
    isLoading: false,
    isSettled: true,
    error: null,
    property: makePropertyChoice(),
    mc: {
      result: null,
      neverSellIlliquid: false,
      isRunning: false,
      error: null,
      run: jest.fn(),
    },
    ...overrides,
  } as CompositeProjectionValue

  render(
    <CompositeProjectionProvider value={ctx}>
      <WealthOverTime />
    </CompositeProjectionProvider>,
  )
}

describe("WealthOverTime crossing marker", () => {
  it("marks the age the balance reaches the target", () => {
    renderWithCtx()
    expect(screen.getByText("Age 62")).toBeInTheDocument()
  })

  it("marks no crossing when the target is already met today", () => {
    // The crossing is scanned over drawdown rows, which start at the plan's
    // retirement age — so someone already past the target gets a marker on
    // the very first point of the chart, labelling the plan's start as the
    // moment they arrived. The verdict above the chart says "today".
    renderWithCtx({ projection: projection({ liquidAssets: 2_429_000 }) })
    expect(screen.queryByText(/^Age \d+$/)).not.toBeInTheDocument()
  })
})

describe("WealthOverTime stress test results", () => {
  const stressed = (
    overrides: Partial<MonteCarloResult>,
    ctx: Partial<CompositeProjectionValue> = {},
    neverSellIlliquid = false,
  ): void =>
    renderWithCtx({
      mc: {
        result: { ...fixtureMonteCarloResult, ...overrides },
        neverSellIlliquid,
        isRunning: false,
        error: null,
        run: jest.fn(),
      },
      ...ctx,
    })

  const withProperty = {
    projection: projection({
      yearlyProjections: [
        { ...(row(61, 1_000_000) as object), housingValue: 800_000 },
        row(62, 1_900_000),
      ] as never,
    }),
  }

  it("says the property was kept when the run never sold it", () => {
    stressed({ depletionAgeDistribution: depleted(170) }, withProperty, true)
    expect(screen.getByText("Savings ran out")).toBeInTheDocument()
    expect(
      screen.getByText(/your home was kept in every market/i),
    ).toBeInTheDocument()
  })

  it("asks for a re-run when the property setting no longer matches", () => {
    // The choice is "may be sold"; these results kept the property.
    stressed({ depletionAgeDistribution: depleted(170) }, withProperty, true)
    expect(
      screen.getByText(/run again to apply the property setting/i),
    ).toBeInTheDocument()
  })

  const depleted = (
    depletedCount: number,
  ): MonteCarloResult["depletionAgeDistribution"] => ({
    ...fixtureMonteCarloResult.depletionAgeDistribution,
    depletedCount,
    survivedCount: fixtureMonteCarloResult.iterations - depletedCount,
  })

  it("does not round a handful of failed markets down to 0%", () => {
    stressed({ successRate: 99.7, depletionAgeDistribution: depleted(3) })
    const ranOut = screen.getByText("Ran out").parentElement
    expect(ranOut).toHaveTextContent("<1%")
    expect(ranOut).not.toHaveTextContent("0%")
  })

  it("names the bottom-10% outcome in the same plain words as the Wealth tab", () => {
    stressed({})
    const badly = screen.getByText("If things go badly").parentElement
    expect(badly).toHaveTextContent("worst 1 in 10")
  })

  it("does not round a handful of failed markets up to 100% held out", () => {
    stressed({ successRate: 99.7, depletionAgeDistribution: depleted(3) })
    const heldOut = screen.getByText("Money held out").parentElement
    expect(heldOut).toHaveTextContent(">99%")
    expect(heldOut).not.toHaveTextContent("100%")
  })

  it("says how often and at what age the property was sold", () => {
    stressed({ liquidatedCount: 170, medianLiquidationAge: 86 })
    expect(
      screen.getByText(
        'Your home is sold to cover spending in 170 of 1,000 runs, typically at 86. "Ran out" counts markets where the money ran out even after the sale.',
      ),
    ).toBeInTheDocument()
  })

  it("counts a handful of property sales", () => {
    stressed({ liquidatedCount: 2, medianLiquidationAge: 91 })
    expect(screen.getByText(/home is sold/)).toHaveTextContent(
      "in 2 of 1,000 runs",
    )
  })

  it("says nothing about a property sale when no market sold", () => {
    stressed({ liquidatedCount: 0, medianLiquidationAge: undefined })
    expect(screen.queryByText(/home is sold/)).not.toBeInTheDocument()
  })
})

describe("WealthOverTime property sales", () => {
  const sold = projection({
    yearlyProjections: [
      { ...(row(61, 1_000_000) as object), propertySales: [] },
      {
        ...(row(62, 1_900_000) as object),
        propertySales: [{ reason: "OUT_OF_MONEY", amount: 400_000 }],
      },
      {
        ...(row(63, 2_000_000) as object),
        propertySales: [{ reason: "PLANNED", amount: 0 }],
      },
    ] as never,
  })

  it("marks each sale on both views of the chart", async () => {
    renderWithCtx({ projection: sold })
    expect(screen.getByText("Home sold at 62")).toBeInTheDocument()
    expect(screen.getByText("Home sold at 63, as planned")).toBeInTheDocument()

    await userEvent.click(
      screen.getByRole("button", { name: "What it's made of" }),
    )
    expect(screen.getByText("Home sold at 62")).toBeInTheDocument()
  })

  it("has no property choice of its own", () => {
    renderWithCtx({ projection: sold })
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument()
  })

  it("tests with the choice it is given", async () => {
    const run = jest.fn()
    const property = makePropertyChoice({ neverSell: true })
    renderWithCtx({
      projection: sold,
      phases: [{ planId: "p1", fromAge: 61 }],
      property,
      mc: {
        result: null,
        neverSellIlliquid: false,
        isRunning: false,
        error: null,
        run,
      },
    })
    await userEvent.click(screen.getByRole("button", { name: "Run the test" }))
    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({ neverSellIlliquid: true }),
    )
  })
})

describe("WealthOverTime for a retired owner", () => {
  const retired = projection({ currentAge: 61, retirementAge: 58 })

  it("marks no crossing: the balance reaching the target in drawdown is not an arrival", () => {
    renderWithCtx({ currentAge: 61, projection: retired })
    expect(screen.queryByText(/^Age \d+$/)).not.toBeInTheDocument()
  })

  it("describes the balance as money being drawn down, not saved toward retiring", () => {
    renderWithCtx({ currentAge: 61, projection: retired })
    expect(
      screen.queryByText(/target you need to retire on/i),
    ).not.toBeInTheDocument()
    expect(screen.getByText(/as you draw it down/i)).toBeInTheDocument()
  })
})
