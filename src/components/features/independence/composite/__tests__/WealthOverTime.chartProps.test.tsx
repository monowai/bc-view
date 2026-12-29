import React from "react"
import { render } from "@testing-library/react"
import "@testing-library/jest-dom"
import { CHART_PALETTE, OUTCOME_BANDS } from "@lib/chartPalette"
import type { CompositeProjectionResult } from "types/independence"
import {
  CompositeProjectionProvider,
  type CompositeProjectionValue,
} from "../CompositeProjectionContext"

type ChartProps = Record<string, any>
const mockCaptured: Record<string, ChartProps[]> = {}
let mockHideValues = false

jest.mock("recharts", () => {
  const capture = (name: string) =>
    function Stub(props: ChartProps): React.ReactElement {
      ;(mockCaptured[name] ??= []).push(props)
      return <div>{name === "Tooltip" ? null : props.children}</div>
    }
  return new Proxy(
    {},
    {
      get: (_t, name) => (name === "__esModule" ? true : capture(String(name))),
    },
  )
})

jest.mock("@hooks/usePrivacyMode", () => ({
  usePrivacyMode: () => ({ hideValues: mockHideValues }),
}))

import WealthOverTime from "../WealthOverTime"
import { makePropertyChoice } from "@test-fixtures/independence"

const row = (age: number): never =>
  ({ age, year: 2026 + age - 61, endingBalance: 1_000_000 + age }) as never

const mcResult = {
  successRate: 90,
  iterations: 1000,
  liquidatedCount: 0,
  terminalBalancePercentiles: { p10: 1, p25: 2, p50: 3, p75: 4, p90: 5 },
  depletionAgeDistribution: { depletedCount: 0 },
  yearlyBands: [{ year: 2026, p10: 1, p25: 2, p50: 3, p75: 4, p90: 5 }],
}

function renderChart(
  hideValues = false,
  answered: Partial<CompositeProjectionResult> = {},
): void {
  Object.keys(mockCaptured).forEach((k) => delete mockCaptured[k])
  mockHideValues = hideValues
  const ctx = {
    plans: [],
    phases: [],
    setPhases: jest.fn(),
    // just chosen; the projection is still in SGD
    displayCurrency: "NZD",
    setDisplayCurrency: jest.fn(),
    excludedPlanIds: new Set<string>(),
    toggleExclusion: jest.fn(),
    setCompositeWorkScenarioId: jest.fn(),
    refreshProjection: jest.fn(),
    currentAge: 59,
    projection: {
      asOfDate: "2026-09-18",
      displayCurrency: "SGD",
      phases: [],
      totalAssets: 0,
      liquidAssets: 500_000,
      fiNumber: 1_810_000,
      runwayYears: 30,
      isSustainable: true,
      yearlyProjections: [row(61), row(62)],
      warnings: [],
      ...answered,
    } as unknown as CompositeProjectionResult,
    isLoading: false,
    isSettled: true,
    error: null,
    property: makePropertyChoice(),
    mc: { result: mcResult, isRunning: false, error: null, run: jest.fn() },
  } as unknown as CompositeProjectionValue
  render(
    <CompositeProjectionProvider value={ctx}>
      <WealthOverTime />
    </CompositeProjectionProvider>,
  )
}

describe("WealthOverTime chart frame", () => {
  it("uses the journey chart's margin, axes and y-domain", () => {
    renderChart()
    const { ComposedChart, CartesianGrid, XAxis, YAxis } = mockCaptured
    expect(ComposedChart[0].margin).toEqual({
      top: 8,
      right: 16,
      bottom: 20,
      left: 0,
    })
    expect(CartesianGrid[0]).toEqual({
      strokeDasharray: "3 3",
      stroke: CHART_PALETTE.gridFaint,
      vertical: false,
    })
    const { domain, ticks, ...x } = XAxis[0]
    expect(domain).toHaveLength(2)
    expect(Array.isArray(ticks)).toBe(true)
    expect(x).toEqual({
      dataKey: "age",
      type: "number",
      scale: "linear",
      allowDataOverflow: true,
      tick: { fontSize: 11, fill: CHART_PALETTE.text },
      tickLine: false,
      axisLine: false,
      label: {
        value: "Age",
        position: "insideBottom",
        offset: -10,
        fontSize: 11,
        fill: CHART_PALETTE.text,
      },
    })
    expect(YAxis[0]).toMatchObject({
      tick: { fontSize: 11, fill: CHART_PALETTE.text },
      tickLine: false,
      axisLine: false,
      width: 54,
    })
    expect(YAxis[0].domain[0]).toBe(0)
    expect(YAxis[0].tickFormatter(2_000_000)).toBe("2.0M")
  })

  it("masks the money axis with three stars in privacy mode", () => {
    renderChart(true)
    expect(mockCaptured.YAxis[0].tickFormatter(2_000_000)).toBe("***")
  })

  it("names the Monte Carlo bands in plain words and leaves their legend type alone", () => {
    renderChart()
    const bandArea = (dataKey: string): ChartProps =>
      mockCaptured.Area.find((p) => p.dataKey === dataKey) as ChartProps
    expect(bandArea("p10Base")).toEqual({
      type: "monotone",
      dataKey: "p10Base",
      fill: "transparent",
      stroke: "none",
      stackId: "outer",
      isAnimationActive: false,
    })
    expect(bandArea("outerWidth")).toEqual({
      type: "monotone",
      dataKey: "outerWidth",
      fill: OUTCOME_BANDS.outer,
      stroke: "none",
      stackId: "outer",
      isAnimationActive: false,
      name: "Range of outcomes",
    })
    expect(bandArea("p25Base").stackId).toBe("inner")
    expect(bandArea("innerWidth")).toMatchObject({
      fill: OUTCOME_BANDS.inner,
      name: "Most likely range",
    })
    expect(bandArea("innerWidth")).not.toHaveProperty("legendType")
    expect(mockCaptured.Line.find((p) => p.dataKey === "p50")).toEqual({
      type: "monotone",
      dataKey: "p50",
      stroke: OUTCOME_BANDS.median,
      strokeWidth: 1.5,
      strokeDasharray: "5 4",
      dot: false,
      isAnimationActive: false,
      name: "Middle outcome",
    })
  })
})

describe("WealthOverTime with svc-retire's own age", () => {
  const year = (age: number, startingBalance: number): never =>
    ({
      age,
      year: 2026 + age - 61,
      startingBalance,
      endingBalance: 0,
    }) as never

  it("draws the target rising with prices, crossed at the marked age", () => {
    renderChart(false, {
      currentAge: 60,
      fiNumber: 1_000_000,
      fiAchievementAge: 62,
      realYearsToFi: 2,
      phases: [{ assumptions: { inflationRate: 0.1 } }] as never,
      accumulationProjections: [year(60, 500_000)],
      yearlyProjections: [year(61, 1_050_000), year(62, 1_300_000)],
    })
    const rows = mockCaptured.ComposedChart[0].data
    expect(
      rows.map((r: ChartProps) => [r.age, r.balance, Math.round(r.target)]),
    ).toEqual([
      [60, 500_000, 1_000_000],
      [61, 1_050_000, 1_100_000],
      [62, 1_300_000, 1_210_000],
    ])
    // The simulated range of 2026 is that at its end, as age 62 starts.
    expect(rows[1].p50).toBeUndefined()
    expect(rows[2].p50).toBe(3)
    expect(mockCaptured.Line.map((l) => l.dataKey)).toEqual(
      expect.arrayContaining(["balance", "target"]),
    )
    expect(mockCaptured.ReferenceLine.map((l) => l.x)).toContain(62)
  })
})
