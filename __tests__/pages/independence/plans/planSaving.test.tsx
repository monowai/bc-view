import React from "react"
import { render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import { SWRConfig } from "swr"
import { makeIndependenceSettings, makePlan } from "@test-fixtures/independence"
import { makeGroupTotal } from "@test-fixtures/beancounter"
import PlanViewPage from "@pages/independence/plans/[id]"

jest.mock("next/router", () => ({
  useRouter: () => ({
    query: { id: "plan-1" },
    push: jest.fn(),
    asPath: "/independence/plans/plan-1",
  }),
}))

// No policy pays out here.
jest.mock(
  "@components/features/independence/useIndependencePlanProjections",
  () => ({
    useIndependencePlanProjections: () => ({ pensionProjections: [] }),
  }),
)

const Page = PlanViewPage as React.ComponentType<Record<string, unknown>>

const holdings = {
  positions: {
    fund: {
      asset: {
        id: "fund",
        name: "Fund",
        code: "FUND",
        assetCategory: { id: "MUTUAL FUND", name: "Mutual Fund" },
        market: { code: "US" },
        effectiveReportCategory: "Equity",
      },
      quantityValues: { total: 1 },
      moneyValues: { PORTFOLIO: { marketValue: 100_000 } },
    },
  },
  groupTotals: {
    ASSET_CLASS: { Equity: makeGroupTotal({ marketValue: 100_000 }) },
  },
}

/** What svc-retire answers when it works the saving out as `monthlyContribution`. */
const projectionSaving = (monthlyContribution: number): unknown => ({
  planId: "plan-1",
  asOfDate: "2026-01-01",
  currency: "SGD",
  totalAssets: 100_000,
  liquidAssets: 100_000,
  yearlyProjections: [],
  effectiveStrategy: "FIRE",
  fiMetrics: {
    fiNumber: 900_000,
    fiProgress: 11.1,
    gapToFi: 800_000,
    netMonthlyExpenses: 3_000,
    totalMonthlyIncome: 0,
    savingsRate: 20,
    isCoastFire: false,
    isFinanciallyIndependent: false,
  },
  planInputs: {
    monthlyExpenses: 3_000,
    workingIncomeMonthly: 8_000,
    monthlyContribution,
    inflationRate: 0.03,
    blendedReturnRate: 0.05,
    currentAge: 40,
    retirementAge: 60,
    lifeExpectancy: 90,
  },
})

/** Answers every read the page makes; one it has no answer for is an empty list. */
const serve = (answers: Record<string, unknown>): void => {
  ;(global.fetch as jest.Mock).mockImplementation((url: string) => {
    const data = answers[url.split("?")[0]] ?? []
    return Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ data }),
    })
  })
}

const PROJECTION = "/api/independence/projection/plan-1"

const projectionRequest = (): Record<string, unknown> => {
  const call = (global.fetch as jest.Mock).mock.calls.find(
    ([url]) => url === PROJECTION,
  )
  return JSON.parse(call[1].body)
}

describe("the monthly saving on the plan page", () => {
  // Left over and invested: 80% of 8,000 less 5,000 spent and 1,000 tax.
  const OWN_SUM = "SGD1,600/mo"
  const plan = makePlan({
    workingIncomeMonthly: 8_000,
    workingExpensesMonthly: 5_000,
    taxesMonthly: 1_000,
    investmentAllocationPercent: 0.8,
    cashAllocation: 0.2,
    equityAllocation: 0.8,
    housingAllocation: 0,
  })

  it.each([
    {
      name: "the current work scenario's, not that of the plan's own pay",
      service: 2_400,
    },
    {
      name: "what is left after insurance premiums",
      service: 1_200,
    },
  ])("is $name", async ({ service }) => {
    serve({
      "/api/independence/plans": [plan],
      "/api/independence/plans/plan-1": plan,
      "/api/independence/settings": makeIndependenceSettings({
        yearOfBirth: 1986,
        targetIndependenceAge: 60,
      }),
      "/api/portfolios": [{ id: "pf-1", code: "MAIN", marketValue: 100_000 }],
      "/api/holdings/aggregated": holdings,
      [PROJECTION]: projectionSaving(service),
    })
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <Page />
      </SWRConfig>,
    )

    expect(
      await screen.findByText(`SGD${service.toLocaleString()}/mo`),
    ).toBeInTheDocument()
    expect(screen.queryByText(OWN_SUM)).not.toBeInTheDocument()
    expect(projectionRequest()).not.toHaveProperty("monthlyContribution")
  })
})
