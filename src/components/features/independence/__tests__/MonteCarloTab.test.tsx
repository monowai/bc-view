import React from "react"
import { render, screen, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import type {
  MonteCarloResult,
  RetirementPlan,
  RetirementProjection,
} from "types/independence"
import {
  makePlan as basePlan,
  retirementAgeMissing,
} from "@test-fixtures/independence"
import { ApiError } from "@utils/api/client/request"
import type { AssetBreakdown } from "../useAssetBreakdown"
import type { UseMonteCarloSimulationProps } from "../useMonteCarloSimulation"

// Capture the last props passed to the hook so we can assert on them.
const mockRunSimulation = jest.fn()
let capturedHookProps: UseMonteCarloSimulationProps | undefined = undefined
let mockHookResult: MonteCarloResult | null = null
let mockIsRunning = false
let mockError: Error | null = null

jest.mock("../useMonteCarloSimulation", () => ({
  useMonteCarloSimulation: (props: UseMonteCarloSimulationProps) => {
    capturedHookProps = props
    return {
      result: mockHookResult,
      isRunning: mockIsRunning,
      error: mockError,
      runSimulation: mockRunSimulation,
    }
  },
}))

// Stabilise Recharts: ResponsiveContainer relies on element measurements that
// jsdom doesn't compute, so we render a fixed-size container instead. Without
// this the chart renders as an empty wrapper and the snapshot loses content.
jest.mock("recharts", () => {
  const OriginalModule = jest.requireActual("recharts")
  return {
    ...OriginalModule,
    ResponsiveContainer: ({
      children,
    }: {
      children: React.ReactNode
    }): React.ReactElement => (
      <div style={{ width: 800, height: 400 }}>{children}</div>
    ),
  }
})

import MonteCarloTab from "../MonteCarloTab"
import { fixtureMonteCarloResult } from "../__fixtures__/monteCarloResult"

function makePlan(): RetirementPlan {
  return basePlan({
    name: "Snapshot Plan",
    yearOfBirth: 1965,
    monthlyExpenses: 4000,
    targetBalance: 0,
    isPrimary: true,
  })
}

const assets: AssetBreakdown = {
  liquidAssets: 500_000,
  nonSpendableAssets: 250_000,
  totalAssets: 750_000,
  hasAssets: true,
  isLoaded: true,
}

import { DEFAULT_SCENARIO_STATE } from "../scenario/types"
const scenario = {
  ...DEFAULT_SCENARIO_STATE,
  currentAge: 60,
  retirementAge: 65,
  lifeExpectancy: 90,
  monthlyExpenses: 4000,
  inflation: 0.025,
}

const displayProjection: RetirementProjection = {
  planId: "plan-1",
  asOfDate: "2026-01-01",
  totalAssets: 750_000,
  liquidAssets: 500_000,
  monthlyExpenses: 4000,
  runwayMonths: 336,
  runwayYears: 28,
  currency: "SGD",
  nonSpendableAtRetirement: 250_000,
  housingReturnRate: 0.03,
  yearlyProjections: [
    {
      year: 2026,
      age: 60,
      startingBalance: 500_000,
      investment: 25_000,
      withdrawals: 48_000,
      endingBalance: 530_000,
      inflationAdjustedExpenses: 48_000,
      currency: "SGD",
      nonSpendableValue: 250_000,
      totalWealth: 780_000,
    },
    {
      year: 2031,
      age: 65,
      startingBalance: 600_000,
      investment: 30_000,
      withdrawals: 55_000,
      endingBalance: 650_000,
      inflationAdjustedExpenses: 55_000,
      currency: "SGD",
      nonSpendableValue: 290_000,
      totalWealth: 940_000,
    },
    {
      year: 2036,
      age: 70,
      startingBalance: 680_000,
      investment: 32_000,
      withdrawals: 64_000,
      endingBalance: 700_000,
      inflationAdjustedExpenses: 64_000,
      currency: "SGD",
      nonSpendableValue: 335_000,
      totalWealth: 1_035_000,
    },
    {
      year: 2041,
      age: 75,
      startingBalance: 700_000,
      investment: 30_000,
      withdrawals: 74_000,
      endingBalance: 680_000,
      inflationAdjustedExpenses: 74_000,
      currency: "SGD",
      nonSpendableValue: 388_000,
      totalWealth: 1_068_000,
    },
    {
      year: 2046,
      age: 80,
      startingBalance: 680_000,
      investment: 28_000,
      withdrawals: 86_000,
      endingBalance: 600_000,
      inflationAdjustedExpenses: 86_000,
      currency: "SGD",
      nonSpendableValue: 450_000,
      totalWealth: 1_050_000,
    },
    {
      year: 2051,
      age: 85,
      startingBalance: 600_000,
      investment: 22_000,
      withdrawals: 99_000,
      endingBalance: 480_000,
      inflationAdjustedExpenses: 99_000,
      currency: "SGD",
      nonSpendableValue: 522_000,
      totalWealth: 1_002_000,
    },
    {
      year: 2056,
      age: 90,
      startingBalance: 480_000,
      investment: 16_000,
      withdrawals: 115_000,
      endingBalance: 320_000,
      inflationAdjustedExpenses: 115_000,
      currency: "SGD",
      nonSpendableValue: 605_000,
      totalWealth: 925_000,
    },
  ],
}

const mockProps = {
  plan: makePlan(),
  assets,
  scenario,
  hideValues: false,
  currency: "S$",
  displayProjection,
}

describe("MonteCarloTab snapshot baseline", () => {
  beforeEach(() => {
    capturedHookProps = undefined
    mockRunSimulation.mockClear()
    mockHookResult = fixtureMonteCarloResult
    mockIsRunning = false
  })

  it("matches snapshot with fixture result", () => {
    const { container } = render(<MonteCarloTab {...mockProps} />)
    expect(container).toMatchSnapshot()
  })
})

describe("MonteCarloTab property choice", () => {
  beforeEach(() => {
    capturedHookProps = undefined
    mockRunSimulation.mockClear()
    mockHookResult = null
    mockIsRunning = false
  })

  it("has no tick of its own", () => {
    render(<MonteCarloTab {...mockProps} />)
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument()
  })

  it("says what the choice says, false included", () => {
    render(
      <MonteCarloTab
        {...mockProps}
        property={{ neverSell: false, request: false }}
      />,
    )
    expect(capturedHookProps?.neverSellIlliquid).toBe(false)
  })

  const changeChoice = (): void => {
    const { rerender } = render(
      <MonteCarloTab
        {...mockProps}
        property={{ neverSell: false, request: undefined }}
      />,
    )
    rerender(
      <MonteCarloTab
        {...mockProps}
        property={{ neverSell: true, request: true }}
      />,
    )
  }

  it("runs a test already on the page again when a slider moves", async () => {
    mockHookResult = fixtureMonteCarloResult
    const { rerender } = render(<MonteCarloTab {...mockProps} />)
    for (const liquidAssets of [300_000, 400_000]) {
      rerender(
        <MonteCarloTab
          {...mockProps}
          scenario={{ ...mockProps.scenario, liquidAssets }}
        />,
      )
    }
    await waitFor(() => expect(mockRunSimulation).toHaveBeenCalledTimes(1))
  })

  it("runs a test already on the page again when the choice changes", async () => {
    mockHookResult = fixtureMonteCarloResult
    changeChoice()
    await waitFor(() => expect(mockRunSimulation).toHaveBeenCalled())
    expect(mockRunSimulation).toHaveBeenCalledTimes(1)
    expect(mockRunSimulation).toHaveBeenCalledWith(1000)
  })

  it("runs no test nobody asked for", () => {
    changeChoice()
    expect(mockRunSimulation).not.toHaveBeenCalled()
  })
})

describe("MonteCarloTab — a refused stress test", () => {
  beforeEach(() => {
    mockHookResult = null
    mockIsRunning = false
    const { message, code } = retirementAgeMissing
    mockError = new ApiError(400, message, code)
  })
  afterEach(() => {
    mockError = null
  })

  it.each([
    ["leads the owner to the age it needs", false, 1],
    ["gives a reader of a shared plan only the reason", true, 0],
  ])("%s", (_, isSharedPlan, links) => {
    render(
      <MonteCarloTab
        plan={makePlan()}
        assets={assets}
        scenario={scenario}
        hideValues={false}
        currency="SGD"
        displayProjection={displayProjection}
        isSharedPlan={isSharedPlan}
      />,
    )
    expect(
      screen.getByText(retirementAgeMissing.message, { exact: false }),
    ).toBeInTheDocument()
    expect(
      screen.queryAllByRole("link", { name: "Set it on your profile" }),
    ).toHaveLength(links)
  })
})
