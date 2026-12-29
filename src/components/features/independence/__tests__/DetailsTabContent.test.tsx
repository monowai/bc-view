import React from "react"
import { render, screen } from "@testing-library/react"
import DetailsTabContent from "../DetailsTabContent"
import {
  IndependencePlan,
  RetirementPlan,
  RetirementProjection,
} from "types/independence"
import { ScenarioState } from "../scenario/types"

jest.mock("@hooks/usePrivacyMode", () => ({
  usePrivacyMode: () => ({ hideValues: false }),
}))

let mockJourneys: IndependencePlan[] = []
jest.mock("@hooks/useIndependencePlans", () => ({
  useIndependencePlans: () => ({ plans: mockJourneys }),
}))

jest.mock("@lib/independence/valueBasis", () => ({
  isStreamInflationIndexed: () => true,
}))

const mockPlan: RetirementPlan = {
  id: "plan-1",
  ownerId: "owner-1",
  name: "Test Plan",
  planningHorizonYears: 25,
  lifeExpectancy: 90,
  yearOfBirth: 1984,
  monthlyExpenses: 5000,
  expensesCurrency: "SGD",
  cashReturnRate: 0.03,
  equityReturnRate: 0.07,
  housingReturnRate: 0.04,
  inflationRate: 0.025,
  cashAllocation: 0.3,
  equityAllocation: 0.5,
  housingAllocation: 0.2,
  pensionMonthly: 500,
  socialSecurityMonthly: 0,
  otherIncomeMonthly: 0,
  workingIncomeMonthly: 8000,
  workingExpensesMonthly: 6000,
  taxesMonthly: 1500,
  bonusMonthly: 500,
  investmentAllocationPercent: 0.8,
  isPrimary: true,
  createdDate: "2024-01-01",
  updatedDate: "2024-01-01",
}

const mockScenario: ScenarioState = {
  currentAge: 42,
  retirementAge: 60,
  lifeExpectancy: 90,
  liquidAssets: null,
  monthlyExpenses: 5000,
  pensionMonthly: 500,
  socialSecurityMonthly: 0,
  otherIncomeMonthly: 0,
  realReturn: null,
  inflation: 0.025,
  cashToInvestPercent: 0,
}

const mockProjection = {
  planId: "plan-1",
  asOfDate: "2026-01-01",
  totalAssets: 600000,
  liquidAssets: 500000,
  monthlyExpenses: 5000,
  runwayMonths: 240,
  runwayYears: 20,
  currency: "SGD",
  yearlyProjections: [],
  nonSpendableAtRetirement: 200000,
  housingReturnRate: 0.04,
  sustainableMonthlyExpense: 4369,
  expenseAdjustment: -631,
  expenseAdjustmentPercent: -12.6,
  preRetirementAccumulation: {
    yearsToRetirement: 18,
    currentLiquidAssets: 500000,
    liquidAssetsAtRetirement: 850000,
    growthOnExistingAssets: 200000,
    monthlyContribution: 3000,
    totalContributions: 648000,
    futureValueOfContributions: 800000,
    growthOnContributions: 152000,
    currentNonSpendableAssets: 200000,
    nonSpendableAtRetirement: 300000,
    blendedReturnRate: 0.055,
    housingReturnRate: 0.04,
  },
  planInputs: {
    monthlyExpenses: 5000,
    pensionMonthly: 500,
    socialSecurityMonthly: 0,
    otherIncomeMonthly: 0,
    rentalIncomeMonthly: 0,
    workingIncomeMonthly: 8000,
    monthlyContribution: 3000,
    inflationRate: 0.025,
    blendedReturnRate: 0.055,
  },
  fiMetrics: { netMonthlyExpenses: 4800 },
  findings: [
    {
      code: "OFF_TRACK",
      severity: "WARNING" as const,
      title: "Off track — funds run out early",
      detail: "Your savings will be depleted before your life expectancy.",
    },
    {
      code: "REAL_RETURN_LOW",
      severity: "INFO" as const,
      title: "Real return note",
      detail: "Consider reviewing your return assumptions.",
    },
  ],
} as unknown as RetirementProjection

const defaultProps = {
  plan: mockPlan,
  scenario: mockScenario,
  projection: mockProjection,
  effectiveCurrency: "SGD",
  planCurrency: "SGD",
  onEditDetails: jest.fn(),
  currentAge: 42,
  retirementAge: 60,
}

describe("DetailsTabContent", () => {
  beforeEach(() => {
    mockJourneys = []
  })

  it("shows a hint when the plan's journey states a target ending balance", () => {
    mockJourneys = [
      {
        id: "j1",
        ownerId: "owner-1",
        name: "Main journey",
        isPrimary: true,
        targetBalance: 800000,
        createdDate: "2026-01-01",
        updatedDate: "2026-01-01",
      },
    ]
    render(
      <DetailsTabContent
        {...defaultProps}
        plan={{ ...mockPlan, independencePlanId: "j1" }}
      />,
    )

    // Rendered with the plan's own currency (mockPlan.expensesCurrency =
    // "SGD"), not a display currency — the number is unconverted.
    expect(
      screen.getByText("Overridden by the journey target (800,000 SGD)"),
    ).toBeInTheDocument()
  })

  it("shows no hint when the journey's target is exactly 0", () => {
    // 0 is "no target stated" for this hint's purposes (OCR #4113948855) —
    // covered thoroughly by journeyTargetBalance's own tests; this just
    // confirms the wiring doesn't re-introduce it.
    mockJourneys = [
      {
        id: "j1",
        ownerId: "owner-1",
        name: "Main journey",
        isPrimary: true,
        targetBalance: 0,
        createdDate: "2026-01-01",
        updatedDate: "2026-01-01",
      },
    ]
    render(
      <DetailsTabContent
        {...defaultProps}
        plan={{ ...mockPlan, independencePlanId: "j1" }}
      />,
    )

    expect(
      screen.queryByText(/overridden by the journey target/i),
    ).not.toBeInTheDocument()
  })

  it("shows no hint when the plan's journey has never stated a target", () => {
    mockJourneys = [
      {
        id: "j1",
        ownerId: "owner-1",
        name: "Main journey",
        isPrimary: true,
        createdDate: "2026-01-01",
        updatedDate: "2026-01-01",
      },
    ]
    render(
      <DetailsTabContent
        {...defaultProps}
        plan={{ ...mockPlan, independencePlanId: "j1" }}
      />,
    )

    expect(
      screen.queryByText(/overridden by the journey target/i),
    ).not.toBeInTheDocument()
  })

  it("shows no hint when the plan is not grouped into a journey", () => {
    render(<DetailsTabContent {...defaultProps} />)

    expect(
      screen.queryByText(/overridden by the journey target/i),
    ).not.toBeInTheDocument()
  })

  it("shows VerdictBanner with the first finding's title", () => {
    render(<DetailsTabContent {...defaultProps} />)
    expect(
      screen.getByText("Off track — funds run out early"),
    ).toBeInTheDocument()
  })

  it("says the retirement age is not set when it is not", () => {
    render(<DetailsTabContent {...defaultProps} retirementAge={undefined} />)
    expect(
      screen.getByText("at independence · age not set"),
    ).toBeInTheDocument()
  })

  it("renders all three stat tile labels", () => {
    render(<DetailsTabContent {...defaultProps} />)
    expect(
      screen.getByText("Projected funds at retirement"),
    ).toBeInTheDocument()
    expect(screen.getByText("Sustainable spending")).toBeInTheDocument()
    expect(screen.getByText("Net monthly need")).toBeInTheDocument()
  })

  it("labels both sustainable readings when the backend sends a from-today figure", () => {
    render(
      <DetailsTabContent
        {...defaultProps}
        projection={
          {
            ...mockProjection,
            sustainableFromToday: 4799,
            adjustmentFromToday: -201,
          } as RetirementProjection
        }
      />,
    )
    expect(screen.getByText("SGD4,369")).toBeInTheDocument()
    expect(
      screen.getByText(/from independence · or SGD4,799\/mo from today/),
    ).toBeInTheDocument()
  })

  it("shows one unlabelled figure when the backend sends one", () => {
    render(<DetailsTabContent {...defaultProps} />)
    expect(screen.getByText("SGD4,369")).toBeInTheDocument()
    expect(screen.queryByText(/from today/)).not.toBeInTheDocument()
    expect(screen.queryByText(/from independence/)).not.toBeInTheDocument()
  })

  it("keeps the disposal reading alongside the from-today one", () => {
    render(
      <DetailsTabContent
        {...defaultProps}
        projection={
          {
            ...mockProjection,
            sustainableFromToday: 4799,
            sustainableWithLiquidation: 5200,
          } as RetirementProjection
        }
      />,
    )
    expect(
      screen.getByText(
        /from independence · or SGD4,799\/mo from today · or SGD5,200\/mo with disposal/,
      ),
    ).toBeInTheDocument()
  })

  it("does not show Net Monthly Need as a Plan Details row", () => {
    render(<DetailsTabContent {...defaultProps} />)
    // The old Plan Details row used title-case "Net Monthly Need".
    // The new tile uses sentence-case "Net monthly need" — distinct strings.
    expect(screen.queryByText("Net Monthly Need")).not.toBeInTheDocument()
  })

  it("shows the second finding in PlanFindingsCard but not as an extra copy of the first", () => {
    render(<DetailsTabContent {...defaultProps} />)
    // Second finding should appear in PlanFindingsCard
    expect(screen.getByText("Real return note")).toBeInTheDocument()
    // First finding's title appears exactly once — only in the banner, not again in the list
    expect(screen.getAllByText("Off track — funds run out early")).toHaveLength(
      1,
    )
  })

  it("shows SetDateOfBirthNotice instead of tiles when currentAge is null", () => {
    render(<DetailsTabContent {...defaultProps} currentAge={undefined} />)
    expect(screen.getByText(/add your date of birth/i)).toBeInTheDocument()
    expect(
      screen.queryByText("Projected funds at retirement"),
    ).not.toBeInTheDocument()
  })

  it("does not ask the reader of a shared plan for a date of birth", () => {
    render(
      <DetailsTabContent
        {...defaultProps}
        currentAge={undefined}
        isSharedPlan
      />,
    )
    expect(screen.queryByText(/add your date of birth/i)).toBeNull()
    expect(screen.getByText("Net monthly need")).toBeInTheDocument()
  })

  it("dashes the projected funds while there is no projection", () => {
    render(<DetailsTabContent {...defaultProps} projection={null} />)
    const tile = screen.getByText("Projected funds at retirement").parentElement
    expect(tile).toHaveTextContent("Projected funds at retirement–")
  })

  const tile = (label: string): HTMLElement | null =>
    screen.getByText(label).parentElement

  it("shows the funds, the need and the return svc-retire worked out", () => {
    render(<DetailsTabContent {...defaultProps} />)
    expect(tile("Projected funds at retirement")).toHaveTextContent(
      "SGD850,000",
    )
    // Not 5,000 less the pension of 500, which is not paid yet.
    expect(tile("Net monthly need")).toHaveTextContent("SGD4,800")
    expect(screen.getByText("5.5%")).toBeInTheDocument()
  })

  it("keeps funds of 0 at retirement a 0", () => {
    const { preRetirementAccumulation } = mockProjection
    render(
      <DetailsTabContent
        {...defaultProps}
        projection={{
          ...mockProjection,
          preRetirementAccumulation: {
            ...preRetirementAccumulation!,
            liquidAssetsAtRetirement: 0,
          },
        }}
      />,
    )
    expect(tile("Projected funds at retirement")).toHaveTextContent("SGD0")
  })

  it("shows what is held now once there is nothing left to save up", () => {
    render(
      <DetailsTabContent
        {...defaultProps}
        projection={{ ...mockProjection, preRetirementAccumulation: undefined }}
      />,
    )
    expect(tile("Projected funds at retirement")).toHaveTextContent(
      "SGD500,000",
    )
  })

  it("dashes the need and the return while there is no projection", () => {
    render(<DetailsTabContent {...defaultProps} projection={null} />)
    expect(tile("Net monthly need")).toHaveTextContent("Net monthly need–")
    expect(
      screen.getByText("Blended Return Rate").closest(".justify-between"),
    ).toHaveTextContent("Blended Return Rate–")
  })

  it("does not show VerdictBanner when there are no findings", () => {
    const projectionNoFindings = {
      ...mockProjection,
      findings: [],
    } as unknown as RetirementProjection
    render(
      <DetailsTabContent {...defaultProps} projection={projectionNoFindings} />,
    )
    expect(
      screen.queryByText("Off track — funds run out early"),
    ).not.toBeInTheDocument()
  })

  describe("Withdrawal order row", () => {
    it("shows the human label when the projection has wrapper-pool values", () => {
      const projectionWithPools = {
        ...mockProjection,
        withdrawalOrder: "PRO_RATA",
        yearlyProjections: [
          {
            year: 2026,
            startingBalance: 0,
            investment: 0,
            withdrawals: 0,
            endingBalance: 0,
            inflationAdjustedExpenses: 0,
            currency: "SGD",
            nonSpendableValue: 0,
            totalWealth: 0,
            taxDeferredValue: 100000,
            taxFreeValue: 50000,
          },
        ],
      } as unknown as RetirementProjection
      render(
        <DetailsTabContent
          {...defaultProps}
          projection={projectionWithPools}
        />,
      )
      expect(screen.getByText("Withdrawal order")).toBeInTheDocument()
      expect(screen.getByText("Pro rata")).toBeInTheDocument()
    })

    it("hides the row when the projection has no wrapper-pool values", () => {
      const projectionNoPools = {
        ...mockProjection,
        withdrawalOrder: "DEFERRED_FIRST",
        yearlyProjections: [
          {
            year: 2026,
            startingBalance: 0,
            investment: 0,
            withdrawals: 0,
            endingBalance: 0,
            inflationAdjustedExpenses: 0,
            currency: "SGD",
            nonSpendableValue: 0,
            totalWealth: 0,
          },
        ],
      } as unknown as RetirementProjection
      render(
        <DetailsTabContent {...defaultProps} projection={projectionNoPools} />,
      )
      expect(screen.queryByText("Withdrawal order")).not.toBeInTheDocument()
    })

    it("hides the row when there is no projection yet", () => {
      render(<DetailsTabContent {...defaultProps} projection={null} />)
      expect(screen.queryByText("Withdrawal order")).not.toBeInTheDocument()
    })
  })
})
