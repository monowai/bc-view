import { VALUATION_NOT_KNOWN } from "@lib/independence/compositeOutlook"
import React from "react"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"

// ── Router ──────────────────────────────────────────────────────────────────
const mockPush = jest.fn()
let mockQuery: Record<string, string | string[]> = {}
jest.mock("next/router", () => ({
  useRouter: () => ({
    query: mockQuery,
    push: mockPush,
    asPath: "/independence/plans/p1",
  }),
}))

jest.mock("next/head", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

// ── SWR (plans list, for shared plan detection) ─────────────────────────────
let mockPlansData: unknown
jest.mock("swr", () => ({
  __esModule: true,
  default: () => ({ data: mockPlansData }),
}))

// ── API client ──────────────────────────────────────────────────────────────
const mockExportPlan = jest.fn()
const mockTransferPlan = jest.fn()
const mockUpdatePlan = jest.fn()
const mockCopyPlan = jest.fn()
jest.mock("@utils/api/client/independence", () => ({
  plansKey: "/api/independence/plans",
  exportPlan: (...a: unknown[]) => mockExportPlan(...a),
  transferPlan: (...a: unknown[]) => mockTransferPlan(...a),
  updatePlan: (...a: unknown[]) => mockUpdatePlan(...a),
  copyPlan: (...a: unknown[]) => mockCopyPlan(...a),
}))
jest.mock("@utils/api/fetchHelper", () => ({ simpleFetcher: () => jest.fn() }))

// ── Hooks ───────────────────────────────────────────────────────────────────
let mockPlanData: Record<string, unknown>
const mockMutatePlan = jest.fn().mockResolvedValue(undefined)
const mockRefreshHoldings = jest.fn()
const mockUseIndependencePlanData = jest.fn()
jest.mock("@components/features/independence/useIndependencePlanData", () => ({
  useIndependencePlanData: (...a: unknown[]) => {
    mockUseIndependencePlanData(...a)
    return mockPlanData
  },
}))
jest.mock(
  "@components/features/independence/useIndependencePlanProjections",
  () => ({
    useIndependencePlanProjections: () => ({ pensionProjections: [] }),
  }),
)
const mockSettings = {
  yearOfBirth: 1970,
  targetIndependenceAge: 60,
  retiredOn: "2024-03-01",
}
jest.mock("@components/features/independence/useIndependenceSettings", () => ({
  useIndependenceSettings: () => ({ settings: mockSettings }),
}))
let mockJourneys: Array<Record<string, unknown>> = []
jest.mock("@hooks/useIndependencePlans", () => ({
  useIndependencePlans: () => ({ plans: mockJourneys }),
}))
jest.mock("@hooks/usePrivacyMode", () => ({
  usePrivacyMode: () => ({ hideValues: false }),
}))
let mockAssetConfigs: unknown[] = []
jest.mock("@utils/assets/usePrivateAssetConfigs", () => ({
  usePrivateAssetConfigs: () => ({
    configs: mockAssetConfigs,
    assetNames: {},
  }),
}))

const mockSetScenario = jest.fn()
const mockResetScenario = jest.fn()
let mockScenarioDirty = false
let mockLiquidAssets: number | null = null
jest.mock("@components/features/independence/scenario/useScenario", () => ({
  useScenario: (
    _plan: unknown,
    settings?: { targetIndependenceAge: number },
  ) => ({
    scenario: {
      liquidAssets: mockLiquidAssets,
      monthlyExpenses: 4000,
      inflation: 0.02,
      pensionMonthly: 0,
      retirementAge: settings?.targetIndependenceAge ?? null,
    },
    setScenario: mockSetScenario,
    reset: mockResetScenario,
    isDirty: mockScenarioDirty,
  }),
}))
jest.mock(
  "@components/features/independence/scenario/scenarioToPayload",
  () => ({
    ...jest.requireActual(
      "@components/features/independence/scenario/scenarioToPayload",
    ),
    scenarioToPlanUpdatePayload: () => ({ name: "payload" }),
  }),
)

jest.mock("@lib/allocation/aggregateHoldings", () => ({
  ...jest.requireActual("@lib/allocation/aggregateHoldings"),
  transformToAllocationSlices: () => [
    { key: "Cash", value: 1000, label: "Cash" },
    { key: "Property", value: 5000, label: "Property" },
  ],
  serverBreakdownToAllocationSlices: (
    b: Array<{ category: string; value: number }>,
  ) => b.map((x) => ({ key: x.category, value: x.value, label: x.category })),
}))
jest.mock("@lib/categoryMapping", () => ({
  getReportCategory: () => "Cash",
}))

/** The figures a part of the page was given: total, liquid, non-spendable. */
const mockAssetsLine = (
  part: string,
  assets: Record<string, number | null>,
): string =>
  `${part}:${assets.totalAssets},${assets.liquidAssets},${assets.nonSpendableAssets}`

// ── Projection hook + child components, via the barrel ──────────────────────
let mockProjectionState: Record<string, unknown>
const mockResetProjection = jest.fn()
const mockUseUnifiedProjection = jest.fn()

// The page lazy-loads the timeline straight from its own file.
jest.mock("@components/features/independence/TimelineTabContent", () => {
  const R = jest.requireActual("react")
  return {
    __esModule: true,
    default: (p: { lifeExpectancy?: number }) =>
      R.createElement("div", null, `timeline to ${p.lifeExpectancy}`),
  }
})

jest.mock("@components/features/independence", () => {
  const R = jest.requireActual("react")
  return {
    DEFAULT_NON_SPENDABLE_CATEGORIES: ["Property", "Real Estate"],
    INCOME_STREAM_CATEGORIES: ["Retirement Fund"],
    useUnifiedProjection: (args: unknown) => {
      mockUseUnifiedProjection(args)
      return { ...mockProjectionState, resetProjection: mockResetProjection }
    },
    SaveScenarioDialog: (p: {
      isOpen: boolean
      onSave: (mode: "update" | "new", name?: string) => void
      onClose: () => void
    }) =>
      p.isOpen
        ? R.createElement(
            "div",
            { "data-testid": "save-dialog" },
            R.createElement(
              "button",
              { onClick: () => p.onSave("update") },
              "do-update",
            ),
            R.createElement(
              "button",
              { onClick: () => p.onSave("new", "Copy X") },
              "do-new",
            ),
            R.createElement(
              "button",
              { onClick: () => p.onSave("new") },
              "do-new-default",
            ),
            R.createElement("button", { onClick: p.onClose }, "close-save"),
          )
        : null,
    EditPlanDetailsModal: (p: {
      onApply: (o: Record<string, unknown>) => void
      onClose: () => void
    }) =>
      R.createElement(
        "div",
        { "data-testid": "edit-modal" },
        R.createElement(
          "button",
          {
            onClick: () =>
              p.onApply({
                monthlyExpenses: 3000,
                pensionMonthly: 100,
                socialSecurityMonthly: 200,
                otherIncomeMonthly: 300,
                inflationRate: 0.03,
                excludedPortfolioIds: ["pf1"],
              }),
          },
          "apply-details",
        ),
        R.createElement(
          "button",
          { onClick: () => p.onApply({ withdrawalOrder: ["CASH"] }) },
          "apply-order",
        ),
        R.createElement(
          "button",
          { onClick: () => p.onApply({}) },
          "apply-none",
        ),
        R.createElement("button", { onClick: p.onClose }, "close-edit"),
      ),
    MonteCarloTab: (p: { assets: Record<string, number | null> }) =>
      R.createElement("div", null, mockAssetsLine("monte-carlo", p.assets)),
    PlanViewHeader: (p: { onExport: () => void; planName: string }) =>
      R.createElement(
        "button",
        { onClick: p.onExport },
        `export-${p.planName}`,
      ),
    PlanTabNavigation: (p: {
      onTabChange: (t: string) => void
      hasAssets: boolean
    }) =>
      R.createElement(
        "div",
        null,
        R.createElement(
          "button",
          { onClick: () => p.onTabChange("path") },
          "tab-path",
        ),
        R.createElement(
          "button",
          { onClick: () => p.onTabChange("setup") },
          "tab-setup",
        ),
        R.createElement(
          "button",
          { onClick: () => p.onTabChange("standing") },
          "tab-standing",
        ),
      ),
    DetailsTabContent: (p: { onEditDetails: () => void }) =>
      R.createElement("button", { onClick: p.onEditDetails }, "edit-details"),
    AssetsTabContent: () => R.createElement("div", null, "assets-tab"),
    AssetsBreakdown: (p: {
      categorySlices: Array<{ key: string; value: number | null }>
      totalAssets: number | null
      liquidAssets: number | null
      isPending: boolean
      failure?: React.ReactNode
      onToggleCategory: (c: string) => void
      onRefreshHoldings: () => void
      spendableCategories: string[]
    }) =>
      R.createElement(
        "div",
        null,
        R.createElement(
          "span",
          null,
          `slices:${p.categorySlices.map((s) => s.key).join(",")}`,
        ),
        R.createElement(
          "span",
          null,
          `values:${p.categorySlices.map((s) => s.value).join(",")}`,
        ),
        R.createElement(
          "span",
          null,
          `totals:${p.totalAssets},${p.liquidAssets}`,
        ),
        p.isPending && R.createElement("span", null, "working it out"),
        R.createElement("span", { "data-testid": "failure" }, p.failure),
        R.createElement(
          "span",
          null,
          `spendable:${p.spendableCategories.join(",")}`,
        ),
        R.createElement(
          "button",
          { onClick: () => p.onToggleCategory("Cash") },
          "toggle-cash",
        ),
        R.createElement(
          "button",
          { onClick: () => p.onToggleCategory("Equity") },
          "toggle-equity",
        ),
        R.createElement(
          "button",
          { onClick: p.onRefreshHoldings },
          "refresh-holdings",
        ),
      ),
    TimelineTabContent: () => R.createElement("div", null, "timeline"),
    PlanFiOverviewTab: (p: {
      onOpenStressTest: () => void
      assets: Record<string, number | null>
    }) =>
      R.createElement(
        "div",
        null,
        mockAssetsLine("overview", p.assets),
        R.createElement(
          "button",
          { onClick: p.onOpenStressTest },
          "open-stress",
        ),
      ),
    ScenarioBar: (p: {
      onSave: () => void
      onViewChange: (v: string) => void
      view: string
      scenario: Record<string, unknown>
      retired?: boolean
      liquidRange: { actual: number; least: number } | null
      currency: string
    }) =>
      R.createElement(
        "div",
        null,
        R.createElement(
          "span",
          null,
          `retires at ${p.scenario.retirementAge}, retired: ${p.retired}`,
        ),
        R.createElement("span", null, `view:${p.view}`),
        R.createElement(
          "span",
          null,
          p.liquidRange
            ? `slides from ${p.liquidRange.actual}, not under ${p.liquidRange.least}`
            : "no liquid slider",
        ),
        R.createElement("button", { onClick: p.onSave }, "save-scenario"),
        R.createElement(
          "button",
          { onClick: () => p.onViewChange("PENSION") },
          "view-pension",
        ),
      ),
  }
})

jest.mock(
  "@components/features/independence/report/IndependenceReportContainer",
  () => ({
    __esModule: true,
    default: (p: { assets: Record<string, number | null> }) => (
      <div data-testid="report-container">
        {mockAssetsLine("report", p.assets)}
      </div>
    ),
  }),
)

import PlanViewPage from "@pages/independence/plans/[id]"

const Page = PlanViewPage as React.ComponentType<Record<string, unknown>>

// ── Fixtures ────────────────────────────────────────────────────────────────

const basePlan = {
  id: "p1",
  name: "My Plan",
  planningHorizonYears: 30,
  expensesCurrency: "NZD",
  cashAllocation: 0.2,
  equityAllocation: 0.7,
  housingAllocation: 0.1,
  cashReturnRate: 0.02,
  equityReturnRate: 0.07,
  housingReturnRate: 0.03,
  inflationRate: 0.02,
}

const holdings = {
  positions: {
    a: {
      asset: {
        id: "a1",
        name: "ASSET",
        effectiveReportCategory: "Cash",
        expectedReturnRate: 0.05,
      },
      quantityValues: { total: 1 },
      moneyValues: { PORTFOLIO: { marketValue: 1000 } },
    },
    b: {
      asset: { id: "b1", name: "HOUSE", effectiveReportCategory: "Property" },
      quantityValues: { total: 1 },
      moneyValues: { PORTFOLIO: { marketValue: 5000 } },
    },
    c: {
      asset: { id: "c1", name: "NOVAL", assetCategory: { name: "Equity" } },
      quantityValues: { total: 1 },
      moneyValues: {},
    },
  },
}

function setup(
  planOverrides: Record<string, unknown> | null = {},
  data: Record<string, unknown> = {},
  proj: Record<string, unknown> = {},
): void {
  mockPlanData = {
    plan:
      planOverrides === null ? undefined : { ...basePlan, ...planOverrides },
    planError: undefined,
    isClientPlan: false,
    portfoliosData: { data: [{ id: "pf1", marketValue: 100 }] },
    holdingsData: holdings,
    refreshHoldings: mockRefreshHoldings,
    isRefreshingHoldings: false,
    mutatePlan: mockMutatePlan,
    ...data,
  }
  mockProjectionState = {
    adjustedProjection: {
      fiMetrics: {},
      effectiveStrategy: "FIRE",
      planInputs: { lifeExpectancy: 92 },
    },
    baselineProjection: undefined,
    isCalculating: false,
    error: undefined,
    ...proj,
  }
}

const okJson = (body: unknown): Response =>
  ({ ok: true, json: () => Promise.resolve(body) }) as unknown as Response

beforeEach(() => {
  jest.clearAllMocks()
  mockQuery = { id: "p1" }
  mockPlansData = { data: [{ id: "p1", systemUserId: "owner" }] }
  mockAssetConfigs = []
  mockJourneys = []
  mockScenarioDirty = false
  mockLiquidAssets = null
  jest.spyOn(console, "error").mockImplementation(() => {})
  setup()
})

const NO_RATE =
  "No FX rate available for AUD->USD; cannot value ACME (Acme) in USD"

describe("plan view page", () => {
  it("says why the plan could not be projected", () => {
    setup({}, {}, { adjustedProjection: undefined, error: new Error(NO_RATE) })
    render(<Page />)
    expect(
      screen.getByText(`The projection could not be calculated: ${NO_RATE}`),
    ).toBeInTheDocument()
  })

  it("shows an error alert when the plan fails to load", () => {
    setup({}, { planError: new Error("boom") })
    render(<Page />)
    expect(screen.getByText(/Failed to load plan/)).toBeInTheDocument()
  })

  it("shows a spinner while the plan loads", () => {
    setup(null)
    render(<Page />)
    expect(screen.getByText("Loading plan...")).toBeInTheDocument()
  })

  it("warns when the plan was worked out without what is held", () => {
    setup(
      {},
      {},
      { adjustedProjection: { warnings: ["VALUATION_UNAVAILABLE"] } },
    )
    render(<Page />)
    expect(screen.getByText(VALUATION_NOT_KNOWN)).toBeInTheDocument()
  })

  it("lists what could not be loaded and the sale that does not happen", () => {
    setup(
      {},
      {},
      {
        adjustedProjection: {
          warnings: ["PENSION_CONFIGS_UNAVAILABLE", "A_LATER_CODE"],
          unreachedSales: [
            {
              planId: "p1",
              assetId: "a1",
              disposalAge: 97,
              description: "Home",
            },
          ],
        },
      },
    )
    render(<Page />)
    const alert = screen.getByRole("alert")
    expect(alert).toHaveTextContent("Your pension settings could not be loaded")
    expect(alert).toHaveTextContent("Some of what this plan needs")
    expect(alert).toHaveTextContent("The planned sale of Home at age 97")
  })

  it("names what the plan was worked out without", () => {
    setup(
      {},
      {},
      {
        adjustedProjection: {
          leftOut: [
            {
              assetId: "a",
              code: "ACME",
              name: "Acme",
              reason: "NO_PRICE",
            },
          ],
        },
      },
    )
    render(<Page />)
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Worked out without Acme, as its value is not known.",
    )
  })

  it("shows the invalid allocation warning with an edit link", () => {
    setup({ cashAllocation: 0.1, equityAllocation: 0.1, housingAllocation: 0 })
    render(<Page />)
    expect(screen.getByText("Invalid Asset Allocation")).toBeInTheDocument()
    expect(screen.getByText(/totals 20%/)).toBeInTheDocument()
    expect(screen.getByText("Edit plan to fix")).toHaveAttribute(
      "href",
      expect.stringContaining("p1"),
    )
  })

  it("shows the calculating overlay until a projection lands", () => {
    setup({}, {}, { adjustedProjection: undefined, isCalculating: true })
    render(<Page />)
    expect(screen.getByText("Calculating projections...")).toBeInTheDocument()
  })

  it("offers the report link when the plan has assets", () => {
    render(<Page />)
    expect(
      screen.getByText("Independence analysis report").closest("a"),
    ).toHaveAttribute("href", "/independence/plans/p1?view=report")
  })

  it("hides the FI overview for a pension view", async () => {
    render(<Page />)
    expect(screen.getByText("open-stress")).toBeInTheDocument()
    await userEvent.click(screen.getByText("view-pension"))
    expect(screen.queryByText("open-stress")).not.toBeInTheDocument()
  })

  it("opens the stress test from the FI overview", async () => {
    render(<Page />)
    await userEvent.click(screen.getByText("open-stress"))
    expect(screen.getByText(/^monte-carlo:/)).toBeInTheDocument()
    expect(screen.getByText(/^timeline/)).toBeInTheDocument()
  })

  it("falls back to the standing tab on 'path' when there are no assets", async () => {
    setup({}, { holdingsData: undefined, portfoliosData: undefined })
    render(<Page />)
    await userEvent.click(screen.getByText("tab-path"))
    expect(screen.queryByText("timeline")).not.toBeInTheDocument()
    expect(
      screen.queryByText("Independence analysis report"),
    ).not.toBeInTheDocument()
  })

  it("draws the path to an age only once it is known", async () => {
    setup({}, {}, { adjustedProjection: undefined, isCalculating: true })
    const { rerender } = render(<Page />)
    await userEvent.click(screen.getByText("tab-path"))
    expect(await screen.findByText("timeline to undefined")).toBeVisible()
    setup()
    rerender(<Page />)
    expect(screen.getByText("timeline to 92")).toBeVisible()
  })

  it("passes the shared plan owner to the data hook for a shared plan", () => {
    mockPlansData = {
      data: [{ id: "p1", systemUserId: "owner-9" }],
      sharedPlanIds: ["p1"],
    }
    render(<Page />)
    expect(mockUseIndependencePlanData).toHaveBeenCalledWith("p1", "owner-9")
    expect(mockUseUnifiedProjection).toHaveBeenLastCalledWith(
      expect.objectContaining({ isSharedPlan: true, enabled: true }),
    )
  })

  describe("the ages on the sliders", () => {
    const share = (): void => {
      mockPlansData = { data: [{ id: "p1" }], sharedPlanIds: ["p1"] }
    }

    it("are the reader's own on their own plan", () => {
      render(<Page />)
      expect(screen.getByText("retires at 60, retired: true")).toBeVisible()
    })

    it("are the owner's on a shared plan, once the answer carries them", () => {
      share()
      setup(
        {},
        {},
        { adjustedProjection: { planInputs: { retirementAge: 67 } } },
      )
      render(<Page />)
      expect(screen.getByText("retires at 67, retired: false")).toBeVisible()
    })

    it("are not set on a shared plan whose answer carries none", () => {
      share()
      setup({}, {}, { adjustedProjection: undefined })
      render(<Page />)
      expect(screen.getByText("retires at null, retired: false")).toBeVisible()
    })

    it("are not set while it is not known whose plan it is", () => {
      mockPlansData = undefined
      setup({}, {}, { adjustedProjection: undefined })
      render(<Page />)
      expect(screen.getByText("retires at null, retired: false")).toBeVisible()
    })
  })

  it("does not enable the projection until the plans list resolves", () => {
    mockPlansData = undefined
    render(<Page />)
    expect(mockUseUnifiedProjection).toHaveBeenLastCalledWith(
      expect.objectContaining({ enabled: false, isSharedPlan: false }),
    )
  })

  describe("the property choice", () => {
    const tick = (): HTMLElement =>
      screen.getByRole("checkbox", {
        name: /never sell my property to cover spending/i,
      })
    const projectedWith = (): unknown =>
      mockUseUnifiedProjection.mock.lastCall?.[0].property

    it("is saved with a plan in no journey, and drives its projection", async () => {
      setup({ neverSellIlliquid: false })
      const saved = { data: { ...basePlan, neverSellIlliquid: true } }
      mockUpdatePlan.mockResolvedValue(okJson(saved))
      render(<Page />)
      await userEvent.click(screen.getByText("tab-path"))
      await userEvent.click(tick())

      expect(mockUpdatePlan).toHaveBeenCalledWith(
        "p1",
        expect.objectContaining({ name: "My Plan", neverSellIlliquid: true }),
      )
      expect(mockMutatePlan).toHaveBeenCalledWith(saved, false)
      expect(projectedWith()).toMatchObject({ neverSell: true, request: true })
    })

    it("follows the journey for one of its stages, and is changed there", async () => {
      mockJourneys = [{ id: "j1", neverSellIlliquid: true }]
      setup({ independencePlanId: "j1", neverSellIlliquid: false })
      render(<Page />)
      await userEvent.click(screen.getByText("tab-path"))

      expect(screen.queryByRole("checkbox")).not.toBeInTheDocument()
      expect(
        screen.getByText(/Property is never sold to cover spending/),
      ).toBeInTheDocument()
      expect(
        screen.getByRole("link", { name: "Change it for your whole plan" }),
      ).toHaveAttribute("href", "/independence?plan=j1")
      expect(projectedWith()).toMatchObject({
        neverSell: true,
        request: undefined,
      })
    })

    it("states the only journey's choice for an old plan with no link to it", async () => {
      mockJourneys = [{ id: "j1", neverSellIlliquid: true }]
      setup({ neverSellIlliquid: false })
      render(<Page />)
      await userEvent.click(screen.getByText("tab-path"))

      expect(screen.queryByRole("checkbox")).not.toBeInTheDocument()
      expect(projectedWith()).toMatchObject({ neverSell: true, request: true })
    })

    it("does not put a shared plan under the viewer's journey", async () => {
      mockJourneys = [{ id: "j1", neverSellIlliquid: true }]
      mockPlansData = {
        data: [{ id: "p1", systemUserId: "owner" }],
        sharedPlanIds: ["p1"],
      }
      setup({ neverSellIlliquid: false })
      render(<Page />)
      await userEvent.click(screen.getByText("tab-path"))

      expect(screen.queryByRole("checkbox")).not.toBeInTheDocument()
      expect(projectedWith()).toMatchObject({
        neverSell: false,
        request: undefined,
      })
    })

    it("says nothing for a stage of a journey that cannot be seen", () => {
      setup({ independencePlanId: "j-other" })
      render(<Page />)
      expect(projectedWith()).toBeUndefined()
    })

    it("says what happens to the home by the plan's verdict", () => {
      setup(
        { neverSellIlliquid: true },
        {},
        {
          adjustedProjection: {
            fiMetrics: {},
            depletionAge: 74,
            yearlyProjections: [
              { age: 74, housingValue: 500_000, propertySales: [] },
            ],
          },
        },
      )
      render(<Page />)
      expect(
        screen.getByText("Money runs out at 74. Your home is kept."),
      ).toBeInTheDocument()
    })
  })

  it("explains the owner-scoped projection for a shared plan without breakdown", async () => {
    mockPlansData = {
      data: [{ id: "p1" }],
      sharedPlanIds: ["p1"],
    }
    setup(
      {},
      { holdingsData: undefined },
      {
        adjustedProjection: { fiMetrics: {} },
      },
    )
    render(<Page />)
    await userEvent.click(screen.getByText("tab-setup"))
    expect(screen.getByText(/Owner-scoped projection/)).toBeInTheDocument()
  })

  // Held here: cash 1,000 and property 5,000. The service also counts 2,000 in
  // a pension that is in no portfolio.
  describe("what is held", () => {
    const answer = {
      fiMetrics: {},
      effectiveStrategy: "FIRE",
      totalAssets: 8000,
      liquidAssets: 3000,
      planInputs: { lifeExpectancy: 92 },
      currency: "NZD",
      assetBreakdown: [
        { category: "Cash", value: 1000 },
        { category: "Property", value: 5000 },
        { category: "Pension", value: 2000 },
      ],
    }

    it("is the service's in every part of the page", async () => {
      setup({}, {}, { adjustedProjection: answer })
      render(<Page />)
      expect(screen.getByText(/^overview:/)).toHaveTextContent(
        "overview:8000,3000,5000",
      )
      await userEvent.click(screen.getByText("tab-path"))
      expect(screen.getByText("monte-carlo:8000,3000,5000")).toBeInTheDocument()
      await userEvent.click(screen.getByText("tab-setup"))
      expect(screen.getByText("totals:8000,3000")).toBeInTheDocument()
      expect(screen.getByText("values:1000,5000,2000")).toBeInTheDocument()
    })

    it("is the service's in the report", () => {
      mockQuery = { id: "p1", view: ["report"] }
      setup({}, {}, { adjustedProjection: answer })
      render(<Page />)
      expect(screen.getByText("report:8000,3000,5000")).toBeInTheDocument()
    })

    it("is sent on in the plan's currency when shown in another", () => {
      setup(
        {},
        {},
        {
          adjustedProjection: {
            ...answer,
            totalAssets: 4000,
            liquidAssets: 1500,
            currency: "USD",
            displayFxRate: 0.5,
          },
        },
      )
      render(<Page />)
      expect(screen.getByText(/^overview:/)).toHaveTextContent(
        "overview:8000,3000,5000",
      )
    })

    it("stays what it is while another amount is asked", async () => {
      mockLiquidAssets = 9000
      const asked = {
        ...answer,
        totalAssets: 14_000,
        liquidAssets: 9000,
        liquidAssetsWhatIf: { actual: 3000, least: 500 },
      }
      setup({}, {}, { adjustedProjection: asked })
      render(<Page />)
      expect(screen.getByText(/^overview:/)).toHaveTextContent(
        "overview:8000,3000,5000",
      )
      expect(
        screen.getByText("slides from 3000, not under 500"),
      ).toBeInTheDocument()
      await userEvent.click(screen.getByText("tab-setup"))
      expect(screen.getByText("totals:8000,3000")).toBeInTheDocument()
    })

    it("has no slider with a service that asks for no other amount", () => {
      setup({}, {}, { adjustedProjection: answer })
      render(<Page />)
      expect(screen.getByText("no liquid slider")).toBeInTheDocument()
    })

    it("has a slider on a client's plan, which goes by the amount sent", () => {
      setup(
        { clientId: "client-1" },
        { isClientPlan: true },
        { adjustedProjection: answer },
      )
      render(<Page />)
      expect(
        screen.getByText("slides from 3000, not under 0"),
      ).toBeInTheDocument()
    })

    it("is being worked out until the projection arrives", async () => {
      setup({}, {}, { adjustedProjection: null, isCalculating: true })
      render(<Page />)
      expect(screen.getByText(/^overview:/)).toHaveTextContent(
        "overview:null,null,null",
      )
      expect(screen.getByText("no liquid slider")).toBeInTheDocument()
      await userEvent.click(screen.getByText("tab-setup"))
      expect(screen.getByText("working it out")).toBeInTheDocument()
      expect(screen.getByText("totals:null,null")).toBeInTheDocument()
    })

    it("is not known when the projection failed, and says why", async () => {
      setup({}, {}, { adjustedProjection: null, error: new Error("offline") })
      render(<Page />)
      await userEvent.click(screen.getByText("tab-setup"))
      expect(screen.queryByText("working it out")).not.toBeInTheDocument()
      expect(screen.getByText("totals:null,null")).toBeInTheDocument()
      expect(screen.getByTestId("failure")).toHaveTextContent("offline")
    })

    it("is not known when the service could not value it", async () => {
      setup(
        {},
        {},
        {
          adjustedProjection: {
            ...answer,
            totalAssets: 0,
            liquidAssets: 0,
            warnings: ["VALUATION_UNAVAILABLE"],
          },
        },
      )
      render(<Page />)
      await userEvent.click(screen.getByText("tab-setup"))
      expect(screen.getByText("totals:null,null")).toBeInTheDocument()
    })

    it("is not the reader's own on a plan shared with them", async () => {
      mockPlansData = { data: [{ id: "p1" }], sharedPlanIds: ["p1"] }
      setup(
        {},
        {},
        { adjustedProjection: { ...answer, assetBreakdown: undefined } },
      )
      render(<Page />)
      await userEvent.click(screen.getByText("tab-setup"))
      expect(screen.getByText(/Owner-scoped projection/)).toBeInTheDocument()
    })
  })

  describe("setup tab", () => {
    it("defaults spendable categories excluding property and toggles them", async () => {
      render(<Page />)
      await userEvent.click(screen.getByText("tab-setup"))
      expect(screen.getByText("spendable:Cash")).toBeInTheDocument()
      await userEvent.click(screen.getByText("toggle-equity"))
      expect(screen.getByText("spendable:Cash,Equity")).toBeInTheDocument()
      await userEvent.click(screen.getByText("toggle-cash"))
      expect(screen.getByText("spendable:Equity")).toBeInTheDocument()
      expect(mockResetProjection).toHaveBeenCalledTimes(2)
    })

    it("prefers the server's asset breakdown over local holdings", async () => {
      setup(
        {},
        {},
        {
          adjustedProjection: {
            fiMetrics: {},
            totalAssets: 9000,
            liquidAssets: 8000,
            assetBreakdown: [{ category: "CPF", value: 9000 }],
          },
        },
      )
      render(<Page />)
      await userEvent.click(screen.getByText("tab-setup"))
      expect(screen.getByText("slices:CPF")).toBeInTheDocument()
    })

    it("refreshes holdings on request", async () => {
      render(<Page />)
      await userEvent.click(screen.getByText("tab-setup"))
      await userEvent.click(screen.getByText("refresh-holdings"))
      expect(mockRefreshHoldings).toHaveBeenCalled()
    })

    it("uses manual assets when there are no holdings", async () => {
      setup(
        { manualAssets: JSON.stringify({ CASH: 1000, EQUITY: 3000, RE: 500 }) },
        { holdingsData: undefined },
      )
      render(<Page />)
      await userEvent.click(screen.getByText("tab-setup"))
      expect(screen.getByText(/slices:/)).toBeInTheDocument()
    })

    it("groups CPF sub-accounts under their parent category", async () => {
      mockAssetConfigs = [
        { assetId: "a1", isPension: true, lumpSum: 100, cpfPolicy: true },
      ]
      render(<Page />)
      await userEvent.click(screen.getByText("tab-setup"))
      expect(screen.getByText(/slices:/)).toBeInTheDocument()
    })
  })

  describe("edit details", () => {
    it("bridges modal edits into the scenario and closes the modal", async () => {
      render(<Page />)
      await userEvent.click(screen.getByText("edit-details"))
      await userEvent.click(screen.getByText("apply-details"))
      expect(mockSetScenario).toHaveBeenCalledWith({
        monthlyExpenses: 3000,
        pensionMonthly: 100,
        socialSecurityMonthly: 200,
        otherIncomeMonthly: 300,
        inflation: 0.03,
      })
      expect(screen.queryByTestId("edit-modal")).not.toBeInTheDocument()
    })

    it("accepts a withdrawal order only edit", async () => {
      render(<Page />)
      await userEvent.click(screen.getByText("edit-details"))
      await userEvent.click(screen.getByText("apply-order"))
      expect(mockSetScenario).toHaveBeenCalledWith({})
    })

    it("ignores an empty edit and can be dismissed", async () => {
      render(<Page />)
      await userEvent.click(screen.getByText("edit-details"))
      await userEvent.click(screen.getByText("apply-none"))
      await userEvent.click(screen.getByText("edit-details"))
      await userEvent.click(screen.getByText("close-edit"))
      expect(screen.queryByTestId("edit-modal")).not.toBeInTheDocument()
    })
  })

  describe("saving a scenario", () => {
    async function openSave(): Promise<void> {
      await userEvent.click(screen.getByText("save-scenario"))
    }

    it("updates the existing plan and resets the scenario", async () => {
      mockUpdatePlan.mockResolvedValue(okJson({ id: "p1" }))
      render(<Page />)
      await openSave()
      await userEvent.click(screen.getByText("do-update"))
      await waitFor(() => expect(mockResetScenario).toHaveBeenCalled())
      expect(mockUpdatePlan).toHaveBeenCalledWith("p1", { name: "payload" })
      expect(mockMutatePlan).toHaveBeenCalledWith({ id: "p1" }, false)
      expect(screen.queryByTestId("save-dialog")).not.toBeInTheDocument()
    })

    it("keeps the dialog open when the update is rejected", async () => {
      mockUpdatePlan.mockResolvedValue({ ok: false })
      render(<Page />)
      await openSave()
      await userEvent.click(screen.getByText("do-update"))
      await waitFor(() => expect(mockUpdatePlan).toHaveBeenCalled())
      expect(mockResetScenario).not.toHaveBeenCalled()
      expect(screen.getByTestId("save-dialog")).toBeInTheDocument()
    })

    it("copies to a new plan, patches it and navigates", async () => {
      mockCopyPlan.mockResolvedValue(okJson({ data: { id: "p2" } }))
      mockUpdatePlan.mockResolvedValue({ ok: true })
      render(<Page />)
      await openSave()
      await userEvent.click(screen.getByText("do-new"))
      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith("/independence/plans/p2"),
      )
      expect(mockCopyPlan).toHaveBeenCalledWith("p1", "Copy X")
      expect(mockUpdatePlan).toHaveBeenCalledWith("p2", { name: "payload" })
    })

    it("names the copy after the plan when no name is given and still navigates if patching fails", async () => {
      mockCopyPlan.mockResolvedValue(okJson({ data: { id: "p3" } }))
      mockUpdatePlan.mockResolvedValue({ ok: false })
      render(<Page />)
      await openSave()
      await userEvent.click(screen.getByText("do-new-default"))
      await waitFor(() => expect(mockPush).toHaveBeenCalled())
      expect(mockCopyPlan).toHaveBeenCalledWith("p1", "My Plan (Scenario)")
      expect(console.error).toHaveBeenCalledWith(
        "Failed to apply scenario overrides to copied plan",
      )
    })

    it("survives a network failure", async () => {
      mockUpdatePlan.mockRejectedValue(new Error("down"))
      render(<Page />)
      await openSave()
      await userEvent.click(screen.getByText("do-update"))
      await waitFor(() =>
        expect(console.error).toHaveBeenCalledWith(
          "Failed to save scenario:",
          expect.any(Error),
        ),
      )
    })

    it("closes the dialog on cancel", async () => {
      render(<Page />)
      await openSave()
      await userEvent.click(screen.getByText("close-save"))
      expect(screen.queryByTestId("save-dialog")).not.toBeInTheDocument()
    })
  })

  describe("client plan transfer", () => {
    beforeEach(() => setup({ clientId: "client-7" }, { isClientPlan: true }))

    it("transfers and returns to the list", async () => {
      mockTransferPlan.mockResolvedValue({ ok: true })
      render(<Page />)
      expect(screen.getByText(/Managing for client/)).toHaveTextContent(
        "client-7",
      )
      await userEvent.click(screen.getByText("Transfer to Client"))
      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith("/independence"),
      )
    })

    it("shows the server's error message when transfer is refused", async () => {
      mockTransferPlan.mockResolvedValue({
        ok: false,
        json: () => Promise.resolve({ message: "Not allowed" }),
      })
      render(<Page />)
      await userEvent.click(screen.getByText("Transfer to Client"))
      expect(await screen.findByText("Not allowed")).toBeInTheDocument()
    })

    it("falls back to a generic message for an unreadable error body", async () => {
      mockTransferPlan.mockResolvedValue({
        ok: false,
        json: () => Promise.reject(new Error("bad json")),
      })
      render(<Page />)
      await userEvent.click(screen.getByText("Transfer to Client"))
      expect(await screen.findByText("Failed to transfer plan")).toBeVisible()
    })

    it("reports a thrown transfer failure", async () => {
      mockTransferPlan.mockRejectedValue(new Error("offline"))
      render(<Page />)
      await userEvent.click(screen.getByText("Transfer to Client"))
      expect(await screen.findByText("Failed to transfer plan")).toBeVisible()
    })
  })

  describe("export", () => {
    const originalCreate = URL.createObjectURL
    const originalRevoke = URL.revokeObjectURL
    beforeEach(() => {
      URL.createObjectURL = jest.fn(() => "blob:x")
      URL.revokeObjectURL = jest.fn()
    })
    afterEach(() => {
      URL.createObjectURL = originalCreate
      URL.revokeObjectURL = originalRevoke
      delete (window as unknown as Record<string, unknown>).showSaveFilePicker
    })

    it("downloads the plan as JSON via an anchor when no file picker exists", async () => {
      mockExportPlan.mockResolvedValue(okJson({ data: { a: 1 } }))
      const click = jest
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(() => {})
      render(<Page />)
      await userEvent.click(screen.getByText("export-My Plan"))
      await waitFor(() => expect(click).toHaveBeenCalled())
      expect(mockExportPlan).toHaveBeenCalledWith("p1")
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:x")
    })

    it("writes through the file picker when supported", async () => {
      mockExportPlan.mockResolvedValue(okJson({ data: { a: 1 } }))
      const write = jest.fn()
      const close = jest.fn()
      const picker = jest.fn().mockResolvedValue({
        createWritable: () => Promise.resolve({ write, close }),
      })
      ;(window as unknown as Record<string, unknown>).showSaveFilePicker =
        picker
      render(<Page />)
      await userEvent.click(screen.getByText("export-My Plan"))
      await waitFor(() => expect(close).toHaveBeenCalled())
      expect(picker).toHaveBeenCalledWith(
        expect.objectContaining({
          suggestedName: "My_Plan_retirement_plan.json",
        }),
      )
    })

    it("does nothing further when the user aborts the picker", async () => {
      mockExportPlan.mockResolvedValue(okJson({ data: {} }))
      const click = jest
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(() => {})
      ;(window as unknown as Record<string, unknown>).showSaveFilePicker = jest
        .fn()
        .mockRejectedValue(new DOMException("user aborted", "AbortError"))
      render(<Page />)
      await userEvent.click(screen.getByText("export-My Plan"))
      await waitFor(() => expect(mockExportPlan).toHaveBeenCalled())
      expect(click).not.toHaveBeenCalled()
    })

    it("falls back to download when the picker fails", async () => {
      mockExportPlan.mockResolvedValue(okJson({ data: {} }))
      const click = jest
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(() => {})
      ;(window as unknown as Record<string, unknown>).showSaveFilePicker = jest
        .fn()
        .mockRejectedValue(new Error("nope"))
      render(<Page />)
      await userEvent.click(screen.getByText("export-My Plan"))
      await waitFor(() => expect(click).toHaveBeenCalled())
    })

    it("does nothing when the export request is refused", async () => {
      mockExportPlan.mockResolvedValue({ ok: false })
      render(<Page />)
      await userEvent.click(screen.getByText("export-My Plan"))
      await waitFor(() => expect(mockExportPlan).toHaveBeenCalled())
      expect(URL.createObjectURL).not.toHaveBeenCalled()
    })

    it("logs an export failure", async () => {
      mockExportPlan.mockRejectedValue(new Error("x"))
      render(<Page />)
      await userEvent.click(screen.getByText("export-My Plan"))
      await waitFor(() =>
        expect(console.error).toHaveBeenCalledWith(
          "Failed to export plan:",
          expect.any(Error),
        ),
      )
    })
  })

  describe("report view", () => {
    beforeEach(() => {
      mockQuery = { id: "p1", view: ["report"] }
    })

    it("renders the report once the projection is ready", () => {
      render(<Page />)
      expect(screen.getByTestId("report-container")).toBeInTheDocument()
    })

    it("says there is nothing to report without assets", () => {
      setup({}, { holdingsData: undefined })
      render(<Page />)
      expect(screen.getByText(/nothing to report/)).toBeInTheDocument()
      expect(screen.getByText("Back to plan")).toHaveAttribute(
        "href",
        "/independence/plans/p1",
      )
    })

    it("shows the projection error when calculation failed", () => {
      setup(
        {},
        {},
        {
          adjustedProjection: undefined,
          error: new Error("engine down"),
        },
      )
      render(<Page />)
      expect(screen.getByText(/engine down/)).toBeInTheDocument()
    })

    it("shows a spinner while the report is being prepared", () => {
      setup({}, {}, { adjustedProjection: undefined, isCalculating: true })
      render(<Page />)
      expect(screen.getByText("Preparing report...")).toBeInTheDocument()
    })
  })
})
