import React from "react"
import { render, screen, fireEvent } from "@testing-library/react"
import "@testing-library/jest-dom"
import PlanFiOverviewTab from "@components/features/independence/PlanFiOverviewTab"
import type {
  FiMetrics,
  PlanInputs,
  RetirementPlan,
  RetirementProjection,
  YearlyAccumulation,
  YearlyProjection,
} from "types/independence"
import type { ScenarioState } from "@components/features/independence/scenario/types"
import type { AssetBreakdown } from "@components/features/independence/useAssetBreakdown"

// ——— Module mocks ———

jest.mock("recharts", () => ({
  __esModule: true,
  ComposedChart: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="chart">{children}</div>
  ),
  Line: () => null,
  Area: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  ReferenceLine: ({ label }: { label?: { value?: string } }) => (
    <div>{label?.value}</div>
  ),
  ReferenceArea: () => null,
}))

function MockChartFrame({
  children,
}: {
  children: React.ReactNode
}): React.ReactElement {
  return <div data-testid="chart-frame">{children}</div>
}
jest.mock("@components/features/independence/ChartFrame", () => MockChartFrame)

jest.mock("@lib/independence/ageAxis", () => ({
  ageAxisDomain: () => [30, 85],
  ageAxisTicks: () => [30, 40, 50, 60, 70, 80, 85],
}))

const mockRunSimulation = jest.fn()
const mockUseMonteCarloSimulation = jest.fn()

jest.mock("@components/features/independence/useMonteCarloSimulation", () => ({
  useMonteCarloSimulation: (
    ...args: Parameters<typeof mockUseMonteCarloSimulation>
  ) => mockUseMonteCarloSimulation(...args),
}))

// ——— Fixtures ———

function makeAccRow(
  overrides: Partial<YearlyAccumulation> = {},
): YearlyAccumulation {
  return {
    year: 2030,
    age: 35,
    startingBalance: 50_000,
    contribution: 12_000,
    investmentGrowth: 3_000,
    endingBalance: 65_000,
    nonSpendableValue: 0,
    totalWealth: 65_000,
    currency: "SGD",
    ...overrides,
  }
}

function makeDrawdownRow(
  overrides: Partial<YearlyProjection> = {},
): YearlyProjection {
  return {
    year: 2055,
    age: 60,
    startingBalance: 800_000,
    investment: 40_000,
    withdrawals: 36_000,
    endingBalance: 804_000,
    inflationAdjustedExpenses: 36_000,
    currency: "SGD",
    nonSpendableValue: 0,
    totalWealth: 804_000,
    ...overrides,
  }
}

const basePlan: RetirementPlan = {
  id: "plan-1",
  ownerId: "owner-1",
  name: "Test Plan",
  planningHorizonYears: 30,
  lifeExpectancy: 85,
  yearOfBirth: 1985,
  monthlyExpenses: 3_000,
  expensesCurrency: "SGD",
  cashReturnRate: 0.02,
  equityReturnRate: 0.07,
  housingReturnRate: 0.03,
  inflationRate: 0.025,
  cashAllocation: 20,
  equityAllocation: 80,
  housingAllocation: 0,
  pensionMonthly: 0,
  socialSecurityMonthly: 0,
  otherIncomeMonthly: 0,
  workingIncomeMonthly: 5_000,
  workingExpensesMonthly: 2_000,
  taxesMonthly: 500,
  bonusMonthly: 0,
  investmentAllocationPercent: 80,
  isPrimary: true,
  createdDate: "2024-01-01",
  updatedDate: "2024-01-01",
}

const baseProjection: RetirementProjection = {
  planId: "plan-1",
  asOfDate: "2024-01-01",
  totalAssets: 800_000,
  liquidAssets: 800_000,
  monthlyExpenses: 3_000,
  runwayMonths: 360,
  runwayYears: 30,
  nonSpendableAtRetirement: 0,
  housingReturnRate: 0.03,
  currency: "SGD",
  yearlyProjections: [makeDrawdownRow()],
  fiMetrics: {
    fiNumber: 900_000,
    fiProgress: 88,
    gapToFi: 100_000,
    netMonthlyExpenses: 3_000,
    totalMonthlyIncome: 0,
    isCoastFire: false,
    isFinanciallyIndependent: false,
  },
}

const baseScenario: ScenarioState = {
  currentAge: 35,
  retirementAge: 60,
  lifeExpectancy: 85,
  liquidAssets: null,
  monthlyExpenses: 3_000,
  pensionMonthly: 0,
  socialSecurityMonthly: 0,
  otherIncomeMonthly: 0,
  realReturn: null,
  inflation: 0.025,
  cashToInvestPercent: 0,
}

const baseAssets: AssetBreakdown = {
  liquidAssets: 800_000,
  nonSpendableAssets: 0,
  totalAssets: 800_000,
  hasAssets: true,
  isLoaded: true,
}

function renderTab(
  overrides: Partial<React.ComponentProps<typeof PlanFiOverviewTab>> = {},
): ReturnType<typeof render> {
  // Default: no MC result
  mockUseMonteCarloSimulation.mockReturnValue({
    result: null,
    isRunning: false,
    error: null,
    runSimulation: mockRunSimulation,
  })
  return render(
    <PlanFiOverviewTab
      plan={basePlan}
      projection={baseProjection}
      scenario={baseScenario}
      assets={baseAssets}
      effectiveCurrency="SGD"
      currentAge={35}
      isCalculating={false}
      hideValues={false}
      {...overrides}
    />,
  )
}

// =====================================================================
// buildTrajectorySeries — pure helper tests
// =====================================================================

// =====================================================================
// Income-basis collapsible
// =====================================================================

describe("income basis collapsible", () => {
  it("shows the service's gap, and none where it sent no FI figures", () => {
    const fiMetrics = baseProjection.fiMetrics!
    const { unmount } = renderTab({
      projection: {
        ...baseProjection,
        fiMetrics: { ...fiMetrics, gapToFi: 777_000 },
      },
    })
    expect(screen.getByText("Gap to FI").parentElement).toHaveTextContent("777")
    unmount()
    renderTab({ projection: { ...baseProjection, fiMetrics: undefined } })
    expect(screen.getAllByText("FI Target")[0].parentElement).toHaveTextContent(
      "–",
    )
    expect(screen.getByText("Gap to FI").parentElement).toHaveTextContent("–")
  })

  it("renders the section title under the KPI row, collapsed by default", () => {
    renderTab()
    expect(
      screen.getByText("How your FI Target is calculated"),
    ).toBeInTheDocument()
    // Content should be hidden (not in DOM) when collapsed
    expect(
      screen.queryByText("Monthly retirement expenses"),
    ).not.toBeInTheDocument()
  })

  it("expands and shows content when the title button is clicked", () => {
    renderTab()
    fireEvent.click(screen.getByText("How your FI Target is calculated"))
    expect(screen.getByText("Monthly retirement expenses")).toBeInTheDocument()
  })

  it("shows the FI Number formula row after expanding", () => {
    renderTab()
    fireEvent.click(screen.getByText("How your FI Target is calculated"))
    expect(
      screen.getByText(/25× annual net spend at the 4% rule/),
    ).toBeInTheDocument()
  })
})

// =====================================================================
// MC slim panel — results grid removed, stress test link
// =====================================================================

describe("svc-retire's own answers", () => {
  // The balance passes today's number at 50, but prices have risen by then.
  const crossing = {
    ...baseProjection,
    accumulationProjections: [
      makeAccRow({ age: 50, year: 2045, endingBalance: 950_000 }),
    ],
  }

  it("says independence comes at the age svc-retire found", () => {
    renderTab({ projection: { ...crossing, fiAchievementAge: 57 } })
    const tile = screen.getByText("FI at age").parentElement
    expect(tile).toHaveTextContent("57")
    expect(tile).toHaveTextContent("22 years away")
  })

  it("names no age when svc-retire found none", () => {
    renderTab({ projection: crossing })
    expect(screen.queryByText("FI at age")).not.toBeInTheDocument()
  })

  const incomeRow = (fiMetrics: Partial<FiMetrics>): HTMLElement | null => {
    renderTab({
      projection: {
        ...baseProjection,
        planInputs: { monthlyExpenses: 3_000 } as PlanInputs,
        fiMetrics: { ...baseProjection.fiMetrics!, ...fiMetrics },
      },
    })
    fireEvent.click(screen.getByText("How your FI Target is calculated"))
    return screen.queryByText(/Guaranteed income/)?.closest("div") ?? null
  }

  it("takes off only the income that is paid now", () => {
    const row = incomeRow({
      totalMonthlyIncome: 1_800,
      incomeInPaymentMonthly: 500,
      netMonthlyExpenses: 2_500,
    })
    expect(row).toHaveTextContent("−S$500")
  })

  it("keeps all the income where the figures add up without svc-retire's own", () => {
    const row = incomeRow({
      totalMonthlyIncome: 1_800,
      netMonthlyExpenses: 1_200,
    })
    expect(row).toHaveTextContent("−S$1,800")
  })

  it("shows a dash where all the income contradicts the need below it", () => {
    const row = incomeRow({
      totalMonthlyIncome: 1_800,
      netMonthlyExpenses: 2_500,
    })
    expect(row).toHaveTextContent("–")
    expect(row).not.toHaveTextContent("1,800")
  })

  it("has no row for income when none is paid now", () => {
    expect(
      incomeRow({ totalMonthlyIncome: 1_800, incomeInPaymentMonthly: 0 }),
    ).toBeNull()
  })

  it("starts the working from the expenses svc-retire used", () => {
    renderTab({
      projection: {
        ...baseProjection,
        planInputs: { monthlyExpenses: 3_250 } as PlanInputs,
      },
    })
    fireEvent.click(screen.getByText("How your FI Target is calculated"))
    expect(
      screen.getByText("Monthly retirement expenses").parentElement,
    ).toHaveTextContent("3,250")
  })
})

describe("Monte Carlo slim panel", () => {
  const mcResult = {
    planId: "plan-1",
    iterations: 1000,
    successRate: 85,
    terminalBalancePercentiles: {
      p5: 100_000,
      p10: 150_000,
      p25: 300_000,
      p50: 600_000,
      p75: 900_000,
      p90: 1_200_000,
      p95: 1_500_000,
    },
    yearlyBands: [],
    depletionAgeDistribution: {
      depletedCount: 50,
      survivedCount: 950,
      histogram: {},
    },
    deterministicRunwayYears: 30,
    currency: "SGD",
    parameters: {
      blendedReturnRate: 0.06,
      blendedVolatility: 0.12,
      inflationRate: 0.025,
      inflationVolatility: 0.01,
      housingReturnRate: 0.03,
      housingVolatility: 0.05,
      equityVolatility: 0.15,
      cashVolatility: 0.02,
      equityCashCorrelation: -0.2,
      investmentTaxRate: 0,
    },
    nonSpendableAtStart: 0,
    liquidatedCount: 0,
  }

  function renderWithMcResult(onOpenStressTest?: () => void): void {
    mockUseMonteCarloSimulation.mockReturnValue({
      result: mcResult,
      isRunning: false,
      error: null,
      runSimulation: mockRunSimulation,
    })
    render(
      <PlanFiOverviewTab
        plan={basePlan}
        projection={baseProjection}
        scenario={baseScenario}
        assets={baseAssets}
        effectiveCurrency="SGD"
        currentAge={35}
        isCalculating={false}
        hideValues={false}
        onOpenStressTest={onOpenStressTest}
      />,
    )
  }

  it("does not render the old 4-card MC results grid after a simulation run", () => {
    renderWithMcResult()
    expect(screen.queryByText("Median End Balance")).not.toBeInTheDocument()
    expect(screen.queryByText("Worst 10% Outcome")).not.toBeInTheDocument()
    expect(screen.queryByText("Depletion Risk")).not.toBeInTheDocument()
  })

  it("shows the stress-test redirect text after a simulation run", () => {
    renderWithMcResult()
    expect(
      screen.getByText(
        /Full percentile bands, depletion analysis and terminal balances/,
      ),
    ).toBeInTheDocument()
  })

  it("renders the 'Full stress test →' button when onOpenStressTest is provided", () => {
    const onOpenStressTest = jest.fn()
    renderWithMcResult(onOpenStressTest)
    expect(
      screen.getByRole("button", { name: "Full stress test →" }),
    ).toBeInTheDocument()
  })

  it("calls onOpenStressTest when the button is clicked", () => {
    const onOpenStressTest = jest.fn()
    renderWithMcResult(onOpenStressTest)
    fireEvent.click(screen.getByRole("button", { name: "Full stress test →" }))
    expect(onOpenStressTest).toHaveBeenCalledTimes(1)
  })

  it("does not render the stress test button when onOpenStressTest is not provided", () => {
    renderWithMcResult(undefined)
    expect(
      screen.queryByRole("button", { name: "Full stress test →" }),
    ).not.toBeInTheDocument()
  })

  it("marks on the chart when the home is sold, where the line jumps", () => {
    renderTab({
      projection: {
        ...baseProjection,
        yearlyProjections: [
          makeDrawdownRow(),
          makeDrawdownRow({
            age: 70,
            propertySales: [
              { assetId: "home", reason: "OUT_OF_MONEY", proceeds: 500_000 },
            ] as unknown as YearlyProjection["propertySales"],
          }),
        ],
      },
    })
    expect(screen.getByText("Home sold at 70")).toBeInTheDocument()
  })

  describe("stacked FI progress (portfolio + guaranteed income)", () => {
    it("renders the Social Security segment and combined 'incl. income' total", () => {
      renderTab({
        projection: {
          ...baseProjection,
          fiMetrics: {
            ...baseProjection.fiMetrics!,
            fiProgress: 82,
            retirementAgeFiProgress: 106,
          },
        },
      })
      expect(screen.getByText("+ Social Security")).toBeInTheDocument()
      expect(screen.getByText("incl. income")).toBeInTheDocument()
      // Combined total shown with overflow (unclamped, rounded).
      expect(screen.getByText(/106%/)).toBeInTheDocument()
    })

    it("omits the Social Security segment when there is no guaranteed income", () => {
      renderTab()
      expect(screen.queryByText("+ Social Security")).not.toBeInTheDocument()
      expect(screen.queryByText("incl. income")).not.toBeInTheDocument()
    })
  })
})
