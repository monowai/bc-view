import React from "react"
import { fireEvent, render, screen, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import useSwr from "swr"
import { useRouter } from "next/router"

jest.mock("swr", () => ({
  __esModule: true,
  default: jest.fn(),
  useSWRConfig: () => ({ mutate: jest.fn() }),
}))

// jest.setup.js's router mock returns a fresh object from a plain function —
// this suite asserts on `replace`, so it needs a spy it can read back.
jest.mock("next/router", () => ({ useRouter: jest.fn() }))

// Registration state is the whole point of these tests, so it's per-test.
let mockRegistration = {
  isChecking: false,
  isRegistered: true,
  isNewlyRegistered: false,
  isOnboardingComplete: false,
  markOnboardingComplete: jest.fn(),
  error: null as string | null,
}

jest.mock("@contexts/RegistrationContext", () => ({
  useRegistration: () => mockRegistration,
}))

jest.mock("@contexts/UserPreferencesContext", () => ({
  useUserPreferences: () => ({
    preferences: { preferredName: "Sam" },
    isLoading: false,
  }),
}))

jest.mock("@contexts/MilestonesContext", () => ({
  useMilestones: () => ({ milestones: [], mode: "OFF" }),
}))

jest.mock("@components/features/landing/MarketingLanding", () => ({
  __esModule: true,
  default: () => <div data-testid="marketing" />,
}))

// The dialogs load their own data; here only whether one opened matters, and
// that a closed one is not mounted at all.
jest.mock("@components/features/independence/PayslipModal", () => ({
  __esModule: true,
  default: ({ modalOpen }: { modalOpen: boolean }) =>
    modalOpen ? (
      <div role="dialog" aria-label="Payslip" />
    ) : (
      <div data-testid="payslip-closed" />
    ),
}))

jest.mock("@components/features/wealth/SpendLogDialog", () => ({
  __esModule: true,
  default: ({
    initialTab,
    initialStatement,
  }: {
    initialTab?: string
    initialStatement?: { id: string; kind: string }
  }) => (
    <div
      role="dialog"
      aria-label={initialTab === "statement" ? "Statement" : "Monthly Spend"}
      data-statement={
        initialStatement && `${initialStatement.kind}:${initialStatement.id}`
      }
    />
  ),
}))

// The eye toggle in the header; off unless a test turns it on.
let mockHideValues = false

jest.mock("@hooks/usePrivacyMode", () => ({
  usePrivacyMode: () => ({
    hideValues: mockHideValues,
    toggleHideValues: jest.fn(),
  }),
}))

import Home from "@pages/index"
import { ccyKey, portfoliosKey } from "@utils/api/fetchHelper"
import { accountsKey } from "@utils/api/client/assets"
import { formatDate } from "@utils/formatters"
import { payslipsKey, recurringPayslipKey } from "@utils/api/client/payslips"
import {
  compositeMonteCarloUrl,
  compositeProjectionUrl,
  independencePlansKey,
  independenceSettingsKey,
  plansKey,
  spendStatementsKey,
  workScenariosKey,
} from "@utils/api/client/independence"
import { proposedCountKey } from "@utils/api/client/trns"
import { valuationsKey } from "@utils/api/client/valuations"
import { missingInstitutionsKey } from "@utils/api/client/institutions"
import {
  makeAssetValuations,
  makeAssetWithoutInstitution,
  makeAssetsWithoutInstitution,
} from "@test-fixtures/institution"
import { netWorthUrl } from "@utils/api/client/holdings"
import {
  makeCompositeProjection,
  makeIndependenceSettings,
  makeJourney,
  makePayslipTemplate,
  makeSpendMonthSummary,
  makeWorkScenario,
} from "@test-fixtures/independence"
import { makePayslip } from "@test-fixtures/payslip"
import { makeNetWorth, makePortfolio } from "@test-fixtures/portfolio"
import { SGD, USD } from "@test-fixtures/asset"

const mockReplace = jest.fn()

const SPEND_SHEETS = "/api/independence/spend/sheets"

/** What each endpoint answers; a key left out is still loading. */
type Api = Record<string, unknown>

/** An account with nothing in it: every request answered, all of them empty. */
const NEW_USER: Api = {
  [portfoliosKey]: { data: [] },
  [payslipsKey]: { data: [] },
  [recurringPayslipKey]: { data: null },
  [workScenariosKey]: { data: [] },
  [SPEND_SHEETS]: { currency: null, data: [] },
  [spendStatementsKey]: { data: [] },
  [independencePlansKey]: { data: [] },
  [independenceSettingsKey]: makeIndependenceSettings({ lifeExpectancy: 0 }),
  [proposedCountKey]: { count: 0 },
  [valuationsKey]: makeAssetValuations({ dueCount: 0, assets: [] }),
  [missingInstitutionsKey]: makeAssetsWithoutInstitution([]),
}

const NET_WORTH = "/api/net-worth"

/** The journey as svc-retire projects it: still working, and the money lasts. */
const PROJECTION = makeCompositeProjection({
  isSustainable: true,
  currentAge: 46,
  retirementAge: 60,
  yearlyProjections: [{ age: 90 }] as never,
  phases: [
    {
      planId: "plan-1",
      planName: "Go-Go",
      fromAge: 60,
      toAge: 75,
      expensesCurrency: "SGD",
    },
    {
      planId: "plan-2",
      planName: "Slow-Go",
      fromAge: 75,
      toAge: 90,
      expensesCurrency: "SGD",
    },
  ],
})

/** Steps 1 to 3 done and nothing waiting. */
const SET_UP: Api = {
  ...NEW_USER,
  [portfoliosKey]: { data: [makePortfolio({ id: "pf-0", base: SGD })] },
  [ccyKey]: { data: [USD, SGD] },
  [NET_WORTH]: {
    data: makeNetWorth({
      currency: "SGD",
      totalValue: 1284300,
      monthChange: 18420,
      monthChangePercent: 1.46,
      portfolioCount: 4,
      classificationBreakdown: [
        { classification: "Investment", value: 744894, percentage: 58 },
        { classification: "Property", value: 346761, percentage: 27 },
        { classification: "Cash", value: 192645, percentage: 15 },
      ],
    }),
  },
  [plansKey]: { data: [] },
  [compositeProjectionUrl]: PROJECTION,
  [compositeMonteCarloUrl]: { successRate: 86.3 },
  [payslipsKey]: { data: [makePayslip({ payDate: "2026-11-25" })] },
  [workScenariosKey]: { data: [makeWorkScenario()] },
  [SPEND_SHEETS]: { currency: "SGD", data: [makeSpendMonthSummary()] },
  [independencePlansKey]: {
    data: [
      makeJourney({
        phases: JSON.stringify([{ planId: "plan-1", fromAge: 60 }]),
      }),
    ],
  },
  [independenceSettingsKey]: makeIndependenceSettings({
    yearOfBirth: 1980,
    monthOfBirth: 6,
    targetIndependenceAge: 60,
    lifeExpectancy: 90,
  }),
}

const UNCONFIRMED_STATEMENT = {
  id: "st-1",
  kind: "CARD",
  issuer: "DBS",
  statementDate: "2026-11-30",
  currency: "SGD",
  createdAt: "2026-12-01",
  lines: 48,
  total: 0,
  months: ["2026-11"],
  unconfirmed: 12,
  counted: false,
}

function mockApi(api: Api, failing: string[] = []): void {
  ;(useSwr as jest.Mock).mockImplementation((key: unknown) => {
    // A request is keyed by its URL, or by a list that starts with it; an
    // answer is given for the URL with or without its query.
    const url = String((Array.isArray(key) ? key[0] : key) ?? "")
    const path = url.split("?")[0]
    return {
      data: api[url] ?? api[path],
      error: [url, path].some((u) => failing.includes(u))
        ? new Error("down")
        : undefined,
      isLoading: false,
      mutate: jest.fn(),
    }
  })
}

/** Only the portfolios key matters here; everything else stays empty. */
function mockPortfolios(count: number | undefined): void {
  mockApi({
    ...NEW_USER,
    [portfoliosKey]:
      count === undefined
        ? undefined
        : {
            data: Array.from({ length: count }, (_, i) => ({ id: `pf-${i}` })),
          },
  })
}

function resetPage(): void {
  jest.clearAllMocks()
  mockHideValues = false
  ;(useRouter as jest.Mock).mockReturnValue({
    replace: mockReplace,
    push: jest.fn(),
    query: {},
    pathname: "/",
  })
  mockRegistration = {
    isChecking: false,
    isRegistered: true,
    isNewlyRegistered: false,
    isOnboardingComplete: false,
    markOnboardingComplete: jest.fn(),
    error: null,
  }
}

/** The blue buttons and links on the page: there may be only one. */
function primaryActions(): HTMLElement[] {
  return [
    ...screen.queryAllByRole("link"),
    ...screen.queryAllByRole("button"),
  ].filter((el) => el.className.includes("bg-blue-600"))
}

describe("/ — routing a newly registered account into onboarding", () => {
  beforeEach(resetPage)

  it("sends a brand-new account with no portfolios to /onboarding", () => {
    mockRegistration.isNewlyRegistered = true
    mockPortfolios(0)

    render(<Home />)

    expect(mockReplace).toHaveBeenCalledWith("/onboarding")
  })

  it("leaves a returning user on the home page", () => {
    mockRegistration.isNewlyRegistered = false
    mockPortfolios(0)

    render(<Home />)

    expect(mockReplace).not.toHaveBeenCalled()
  })

  it("leaves a newly registered user who already owns a portfolio", () => {
    mockRegistration.isNewlyRegistered = true
    mockPortfolios(2)

    render(<Home />)

    expect(mockReplace).not.toHaveBeenCalled()
  })

  it("leaves a newly registered user whose onboarding is already complete", () => {
    mockRegistration.isNewlyRegistered = true
    mockRegistration.isOnboardingComplete = true
    mockPortfolios(0)

    render(<Home />)

    expect(mockReplace).not.toHaveBeenCalled()
  })

  it("waits for the portfolios request rather than guessing", () => {
    mockRegistration.isNewlyRegistered = true
    mockPortfolios(undefined)

    render(<Home />)

    expect(mockReplace).not.toHaveBeenCalled()
  })
})

describe("/ — the path, while setting up", () => {
  beforeEach(resetPage)

  it("puts a new user on step 1 of 4, with a labelled progress bar", () => {
    mockApi(NEW_USER)

    render(<Home />)

    expect(
      screen.getByRole("heading", { level: 1, name: "You are on step 1 of 4" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("img", { name: "0 of 4 steps done" }),
    ).toBeInTheDocument()
    expect(screen.getByText("Welcome back, Sam")).toBeInTheDocument()
  })

  it("lists the four steps in order", () => {
    mockApi(NEW_USER)

    render(<Home />)

    const steps = within(screen.getByRole("list", { name: "Your path" }))
    expect(
      steps.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual([
      "Put everything in one place",
      "2. Tell it what you earn and spend · next",
      "3. Build your independence plan · next",
      "4. Test it against bad markets · next",
    ])
  })

  it("offers step 1's ways in, guided setup as the only primary button", () => {
    mockApi(NEW_USER)

    render(<Home />)

    expect(
      screen.getByRole("link", { name: "Start guided setup" }),
    ).toHaveAttribute("href", "/onboarding")
    expect(
      screen.getByRole("link", { name: "Add a portfolio" }),
    ).toHaveAttribute("href", "/portfolios/__NEW__")
    expect(
      screen.getByRole("link", { name: "Import a broker statement" }),
    ).toHaveAttribute("href", "/brokers/import")
    expect(
      screen.getByRole("link", { name: "Open a brokerage account" }),
    ).toHaveAttribute("href", "/tools/open-brokerage")
    expect(primaryActions().map((el) => el.textContent)).toEqual([
      "Start guided setup",
    ])
  })

  it("no longer shows the getting started card or the pillar cards", () => {
    mockApi(NEW_USER)

    render(<Home />)

    expect(screen.queryByText("Let's Get You Started")).not.toBeInTheDocument()
    expect(screen.queryByText("Manage Wealth")).not.toBeInTheDocument()
  })

  it("moves to step 2 with a portfolio, and opens the payslip dialog from it", () => {
    mockApi({ ...NEW_USER, [portfoliosKey]: { data: [{ id: "pf-0" }] } })

    render(<Home />)

    expect(
      screen.getByRole("heading", { level: 1, name: "You are on step 2 of 4" }),
    ).toBeInTheDocument()
    expect(screen.getByText("You have 1 portfolio.")).toBeInTheDocument()
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(screen.queryByTestId("payslip-closed")).not.toBeInTheDocument()
    expect(primaryActions().map((el) => el.textContent)).toEqual([
      "Enter a payslip",
    ])

    fireEvent.click(screen.getByRole("button", { name: "Enter a payslip" }))

    expect(screen.getByRole("dialog", { name: "Payslip" })).toBeInTheDocument()
  })

  it("opens the spend dialog from step 2", () => {
    mockApi({ ...NEW_USER, [portfoliosKey]: { data: [{ id: "pf-0" }] } })

    render(<Home />)
    fireEvent.click(
      screen.getByRole("button", { name: "Log this month's spending" }),
    )

    expect(
      screen.getByRole("dialog", { name: "Monthly Spend" }),
    ).toBeInTheDocument()
  })

  it("shows step 3's checklist and continues with its first unfinished part", () => {
    mockApi({ ...SET_UP, [independencePlansKey]: { data: [makeJourney()] } })

    render(<Home />)

    expect(
      screen.getByRole("heading", { level: 1, name: "You are on step 3 of 4" }),
    ).toBeInTheDocument()
    const checklist = within(
      screen.getByRole("list", { name: "Parts of this step" }),
    )
    expect(
      checklist.getAllByRole("listitem").map((li) => li.textContent),
    ).toEqual(["Done: About you", "Done: Work", "To do: Stages"])
    expect(
      screen.getByRole("link", { name: "Continue with stages" }),
    ).toHaveAttribute("href", "/independence?view=stages")
    expect(
      screen.getByRole("link", { name: "Use the guided setup" }),
    ).toHaveAttribute("href", "/independence/setup")
    expect(primaryActions().map((el) => el.textContent)).toEqual([
      "Continue with stages",
    ])
  })

  it("reads the spend months without asking for the bank accounts", () => {
    mockApi(NEW_USER)

    render(<Home />)

    const keys = (useSwr as jest.Mock).mock.calls.map(([key]) => key)
    expect(keys).toContainEqual(expect.stringContaining(SPEND_SHEETS))
    expect(keys).not.toContain(accountsKey)
  })

  it("reads the portfolios under the page's own key, so they are asked for once", () => {
    mockApi(NEW_USER)

    render(<Home />)

    const keys = (useSwr as jest.Mock).mock.calls.map(([key]) => key)
    expect(
      new Set(keys.filter((k) => String(k).includes("portfolios"))),
    ).toEqual(new Set([portfoliosKey]))
  })

  it("waits for every answer rather than show a step that may be done", () => {
    mockApi({
      ...NEW_USER,
      [payslipsKey]: undefined,
      [workScenariosKey]: undefined,
    })

    render(<Home />)

    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument()
    expect(screen.getByRole("status")).toHaveTextContent("Loading")
  })

  it("waits for the proposed count rather than say nothing is waiting", () => {
    mockApi({ ...SET_UP, [proposedCountKey]: undefined })

    render(<Home />)

    expect(screen.queryByText("Nothing needed here.")).not.toBeInTheDocument()
    expect(screen.getByRole("status")).toHaveTextContent("Loading")
  })

  it("says so when the proposed count could not be loaded", () => {
    mockApi({ ...SET_UP, [proposedCountKey]: undefined }, [proposedCountKey])

    render(<Home />)

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load where you are up to. Try again later.",
    )
  })

  it("waits for the valuations rather than say none are due", () => {
    mockApi({ ...SET_UP, [valuationsKey]: undefined })

    render(<Home />)

    expect(screen.queryByText("Nothing needed here.")).not.toBeInTheDocument()
    expect(screen.getByRole("status")).toHaveTextContent("Loading")
  })

  it("keeps the page, without the values item, when the valuations cannot be loaded", () => {
    mockApi({ ...SET_UP, [valuationsKey]: undefined }, [valuationsKey])

    render(<Home />)

    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(screen.getByRole("region", { name: "Wealth" })).toBeInTheDocument()
    expect(screen.queryByText("Update asset values")).not.toBeInTheDocument()
  })

  it("shows the institutions task while svc-data counts assets without one", () => {
    mockApi({
      ...SET_UP,
      [missingInstitutionsKey]: makeAssetsWithoutInstitution([
        makeAssetWithoutInstitution(),
        makeAssetWithoutInstitution({ assetId: "a2", code: "FUND" }),
      ]),
    })

    render(<Home />)

    const wealth = within(screen.getByRole("region", { name: "Wealth" }))
    expect(wealth.getByText("2 assets need an institution")).toBeInTheDocument()
    expect(
      wealth.getByRole("link", { name: "Choose institutions" }),
    ).toHaveAttribute("href", "/accounts?tab=institutions")
  })

  it("waits for the assets without an institution rather than say none", () => {
    mockApi({ ...SET_UP, [missingInstitutionsKey]: undefined })

    render(<Home />)

    expect(screen.getByRole("status")).toHaveTextContent("Loading")
  })

  it("keeps the page, without the institutions task, when that list cannot be loaded", () => {
    mockApi({ ...SET_UP, [missingInstitutionsKey]: undefined }, [
      missingInstitutionsKey,
    ])

    render(<Home />)

    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(screen.getByRole("region", { name: "Wealth" })).toBeInTheDocument()
    expect(screen.queryByText(/an institution$/)).not.toBeInTheDocument()
  })

  it("shows no institutions task when the count is zero", () => {
    mockApi({ ...SET_UP, [valuationsKey]: makeAssetValuations() })

    render(<Home />)

    expect(screen.queryByText(/an institution$/)).not.toBeInTheDocument()
  })

  it("asks for fresh asset values in the wealth panel when some are due", () => {
    mockApi({ ...SET_UP, [valuationsKey]: makeAssetValuations() })

    render(<Home />)

    const wealth = within(screen.getByRole("region", { name: "Wealth" }))
    expect(wealth.getByText("Update asset values")).toBeInTheDocument()
    expect(
      wealth.getByText("2 accounts and funds need a fresh value."),
    ).toBeInTheDocument()
    expect(wealth.getByRole("link", { name: "Update values" })).toHaveAttribute(
      "href",
      "/accounts/update-values",
    )
  })

  it("asks for nothing until registration has finished", () => {
    mockRegistration.isChecking = true
    mockRegistration.isRegistered = false
    mockRegistration.isOnboardingComplete = true
    mockApi(SET_UP)

    render(<Home />)

    const keys = (useSwr as jest.Mock).mock.calls
      .map(([key]) => key)
      .filter((key) => key !== null)
    expect(keys).toEqual([])
    expect(screen.getByRole("status")).toHaveTextContent("Loading")
  })

  it("waits for the portfolios of a user past onboarding, rather than call them none", () => {
    mockRegistration.isOnboardingComplete = true
    mockPortfolios(undefined)

    render(<Home />)

    expect(screen.queryByText(/You are on step/)).not.toBeInTheDocument()
    expect(screen.getByRole("status")).toHaveTextContent("Loading")
  })

  it("says so when the portfolios could not be loaded, rather than wait for ever", () => {
    mockRegistration.isOnboardingComplete = true
    mockApi({ ...NEW_USER, [portfoliosKey]: undefined }, [portfoliosKey])

    render(<Home />)

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load where you are up to. Try again later.",
    )
    expect(screen.queryByRole("status")).not.toBeInTheDocument()
  })

  it("keeps the page when a refresh fails over facts already loaded", () => {
    mockApi(SET_UP, [
      payslipsKey,
      independencePlansKey,
      independenceSettingsKey,
    ])

    render(<Home />)

    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(screen.getByRole("region", { name: "Wealth" })).toBeInTheDocument()
  })

  it("says so when progress could not be loaded, and claims no step", () => {
    mockApi({ ...NEW_USER, [workScenariosKey]: undefined }, [workScenariosKey])

    render(<Home />)

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load where you are up to. Try again later.",
    )
    expect(screen.queryByText(/You are on step/)).not.toBeInTheDocument()
  })
})

const NEEDS_EVERYTHING: Api = {
  ...SET_UP,
  [spendStatementsKey]: { data: [UNCONFIRMED_STATEMENT] },
  [proposedCountKey]: { count: 4 },
  [workScenariosKey]: {
    data: [
      makeWorkScenario({
        payslipTemplate: makePayslipTemplate({ payDate: "2026-12-25" }),
      }),
    ],
  },
}

const TOTAL_LINK_TITLE = "View all holdings contributing to your net worth"

const panel = (name: string): ReturnType<typeof within> =>
  within(screen.getByRole("region", { name }))

describe("/ — two questions, once set up", () => {
  beforeEach(resetPage)

  it("greets the user and shows no path", () => {
    mockApi(SET_UP)

    render(<Home />)

    expect(
      screen.getByRole("heading", { level: 1, name: "Welcome back, Sam" }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/You are on step/)).not.toBeInTheDocument()
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual(["What do I have?", "Can I stop working?"])
  })

  it("no longer lists where you stand or something else", () => {
    mockApi(SET_UP)

    render(<Home />)

    expect(screen.queryByText("Where you stand")).not.toBeInTheDocument()
    expect(screen.queryByText("Something else?")).not.toBeInTheDocument()
  })

  describe("wealth", () => {
    it("shows the backend's total in the display currency, and its 30-day change", () => {
      mockApi(SET_UP)

      render(<Home />)

      expect(useSwr).toHaveBeenCalledWith(
        netWorthUrl("asAt=today&currency=SGD"),
        expect.anything(),
        expect.anything(),
      )
      const wealth = screen.getByRole("region", { name: "Wealth" })
      expect(wealth).toHaveTextContent("S$1,284,300")
      expect(wealth).toHaveTextContent(
        "Up ▲ S$18,420 in the last 30 days, across 4 portfolios",
      )
      expect(screen.getByTestId("home-change")).toHaveClass("text-gain")
    })

    it("shows a loss with a down arrow and the loss colour", () => {
      mockApi({
        ...SET_UP,
        [NET_WORTH]: {
          data: makeNetWorth({ monthChange: -5300, portfolioCount: 1 }),
        },
      })

      render(<Home />)

      expect(screen.getByRole("region", { name: "Wealth" })).toHaveTextContent(
        "Down ▼ S$5,300 in the last 30 days, across 1 portfolio",
      )
      expect(screen.getByTestId("home-change")).toHaveClass("text-loss")
    })

    it("links the total to the aggregated holdings of several portfolios", () => {
      mockApi({
        ...SET_UP,
        [portfoliosKey]: {
          data: [
            makePortfolio({ id: "pf-0", code: "ONE", base: SGD }),
            makePortfolio({ id: "pf-1", code: "TWO", base: SGD }),
          ],
        },
      })

      render(<Home />)

      const total = panel("Wealth").getByTitle(TOTAL_LINK_TITLE)
      expect(total).toHaveTextContent("S$1,284,300")
      expect(total).toHaveAttribute(
        "href",
        "/holdings/aggregated?codes=ONE%2CTWO",
      )
    })

    it("links the total to the sole portfolio's holdings", () => {
      mockApi({
        ...SET_UP,
        [portfoliosKey]: {
          data: [makePortfolio({ id: "pf-0", code: "ONLY", base: SGD })],
        },
      })

      render(<Home />)

      expect(panel("Wealth").getByTitle(TOTAL_LINK_TITLE)).toHaveAttribute(
        "href",
        "/holdings/ONLY",
      )
    })

    it("links the portfolio count to the portfolios when there are several", () => {
      mockApi(SET_UP)

      render(<Home />)

      expect(
        panel("Wealth").getByRole("link", { name: "4 portfolios" }),
      ).toHaveAttribute("href", "/portfolios")
    })

    it("leaves one portfolio as plain text", () => {
      mockApi({
        ...SET_UP,
        [NET_WORTH]: {
          data: makeNetWorth({ monthChange: -5300, portfolioCount: 1 }),
        },
      })

      render(<Home />)

      const wealth = panel("Wealth")
      expect(wealth.getByText(/across 1 portfolio/)).toBeInTheDocument()
      expect(
        wealth.queryByRole("link", { name: /portfolio/ }),
      ).not.toBeInTheDocument()
    })

    it("leaves the change out when the backend does not know it", () => {
      mockApi({
        ...SET_UP,
        [NET_WORTH]: { data: makeNetWorth({ monthChange: null }) },
      })

      render(<Home />)

      const wealth = panel("Wealth")
      expect(wealth.getByText(/^Across/)).toHaveTextContent(
        "Across 2 portfolios",
      )
      expect(wealth.queryByText(/last 30 days/)).not.toBeInTheDocument()
    })

    it("shows how the total is split, as a labelled bar and in words", () => {
      mockApi(SET_UP)

      render(<Home />)

      const wealth = panel("Wealth")
      expect(
        wealth.getByRole("img", {
          name: "Investment 58.0 percent, Property 27.0 percent, Cash 15.0 percent",
        }),
      ).toBeInTheDocument()
      // One entry a group, each beside a mark of its segment's colour.
      expect(
        within(wealth.getByTestId("home-split"))
          .getAllByRole("listitem")
          .map((entry) => entry.textContent),
      ).toEqual(["Investment 58.0%", "Property 27.0%", "Cash 15.0%"])
    })

    it("hides every money figure in hide-values mode", () => {
      mockHideValues = true
      mockApi(SET_UP)

      render(<Home />)

      const wealth = screen.getByRole("region", { name: "Wealth" })
      expect(wealth).not.toHaveTextContent("1,284,300")
      expect(wealth).not.toHaveTextContent("18,420")
      expect(wealth).toHaveTextContent("****")
      expect(screen.queryByTestId("home-change")).not.toBeInTheDocument()
      expect(wealth).toHaveTextContent("Across 4 portfolios")
    })

    it("shows the panel before the total arrives", () => {
      mockApi({ ...SET_UP, [NET_WORTH]: undefined })

      render(<Home />)

      const wealth = panel("Wealth")
      expect(
        wealth.getByRole("heading", { name: "What do I have?" }),
      ).toBeInTheDocument()
      expect(wealth.getByRole("status")).toHaveTextContent(
        "Adding up what you have…",
      )
      expect(
        screen.getByRole("heading", { name: "Can I stop working?" }),
      ).toBeInTheDocument()
    })

    it("says so when the total could not be read, and keeps the rest", () => {
      mockApi({ ...SET_UP, [NET_WORTH]: undefined }, [NET_WORTH])

      render(<Home />)

      const wealth = panel("Wealth")
      expect(
        wealth.getByText("Your total could not be worked out just now."),
      ).toBeInTheDocument()
      expect(
        wealth.getByRole("link", { name: /Holdings and income/ }),
      ).toBeInTheDocument()
      expect(panel("Independence").getByText("Yes, at 60")).toBeInTheDocument()
    })

    it("links on to holdings, import and rebalance", () => {
      mockApi(SET_UP)

      render(<Home />)

      const wealth = panel("Wealth")
      expect(
        wealth.getByRole("link", { name: /Holdings and income/ }),
      ).toHaveAttribute("href", "/holdings/aggregated")
      expect(
        wealth.getByRole("link", { name: /Add or import/ }),
      ).toHaveAttribute("href", "/brokers/import")
      expect(wealth.getByRole("link", { name: /Rebalance/ })).toHaveAttribute(
        "href",
        "/rebalance/models",
      )
    })
  })

  describe("independence", () => {
    it("answers with the projection's verdict and the sentence under it", () => {
      mockApi(SET_UP)

      render(<Home />)

      const plan = panel("Independence")
      expect(plan.getByText("Yes, at 60")).toBeInTheDocument()
      expect(plan.getByText("Your money lasts to age 90.")).toBeInTheDocument()
    })

    it("says not yet when the money runs out", () => {
      mockApi({
        ...SET_UP,
        [compositeProjectionUrl]: {
          ...PROJECTION,
          isSustainable: false,
          depletionAge: 78,
        },
      })

      render(<Home />)

      const plan = panel("Independence")
      expect(plan.getByText("Not yet")).toBeInTheDocument()
      expect(
        plan.getByText("Your money runs out at age 78."),
      ).toBeInTheDocument()
    })

    it("asks a retired user whether the money will last", () => {
      mockApi({
        ...SET_UP,
        [compositeProjectionUrl]: { ...PROJECTION, currentAge: 63 },
      })

      render(<Home />)

      const plan = panel("Independence")
      expect(
        plan.getByRole("heading", { level: 2, name: "Will my money last?" }),
      ).toBeInTheDocument()
      expect(plan.getByText("Yes")).toBeInTheDocument()
    })

    it("says how many simulated markets the money lasts in, toned by the odds", () => {
      mockApi(SET_UP)

      render(<Home />)

      const odds = panel("Independence").getByText(
        "Lasts in 86 of 100 simulated markets",
      )
      expect(odds).toHaveClass("text-gain")
    })

    it("says the markets are being tested while they are", () => {
      mockApi({ ...SET_UP, [compositeMonteCarloUrl]: undefined })

      render(<Home />)

      const plan = panel("Independence")
      expect(plan.getByText("Testing against bad markets…")).toBeInTheDocument()
      expect(plan.getByText("Yes, at 60")).toBeInTheDocument()
    })

    it("says nothing of the odds when the test failed; the verdict stands", () => {
      mockApi({ ...SET_UP, [compositeMonteCarloUrl]: undefined }, [
        compositeMonteCarloUrl,
      ])

      render(<Home />)

      const plan = panel("Independence")
      expect(plan.queryByText(/simulated markets/)).not.toBeInTheDocument()
      expect(plan.queryByText(/Testing against/)).not.toBeInTheDocument()
      expect(plan.getByText("Yes, at 60")).toBeInTheDocument()
    })

    it("tests the markets only once the projection has arrived", () => {
      mockApi({ ...SET_UP, [compositeProjectionUrl]: undefined })

      render(<Home />)

      const keys = (useSwr as jest.Mock).mock.calls.map(([key]) => key)
      expect(keys.flat()).not.toContain(compositeMonteCarloUrl)
      expect(panel("Independence").getByRole("status")).toHaveTextContent(
        "Working out your plan…",
      )
      expect(screen.getByRole("region", { name: "Wealth" })).toHaveTextContent(
        "$1,284,300",
      )
    })

    it("shows the plan's stages, as a labelled bar and in words", () => {
      mockApi(SET_UP)

      render(<Home />)

      const plan = panel("Independence")
      expect(
        plan.getByRole("img", {
          name: "Plan stages: Go-Go to 75, Slow-Go to 90",
        }),
      ).toBeInTheDocument()
      expect(
        within(plan.getByTestId("home-stages"))
          .getAllByRole("listitem")
          .map((entry) => entry.textContent),
      ).toEqual(["Go-Go to 75", "Slow-Go to 90"])
    })

    it("hides the verdict and its ages in hide-values mode", () => {
      mockHideValues = true
      mockApi(SET_UP)

      render(<Home />)

      const plan = panel("Independence")
      expect(plan.getByText("Your plan is hidden.")).toBeInTheDocument()
      expect(plan.queryByText("Yes, at 60")).not.toBeInTheDocument()
      expect(plan.queryByText(/age 90/)).not.toBeInTheDocument()
      expect(plan.queryByTestId("home-stages")).not.toBeInTheDocument()
    })

    it("says so when the plan could not be projected, and leaves wealth working", () => {
      mockApi({ ...SET_UP, [compositeProjectionUrl]: undefined }, [
        compositeProjectionUrl,
      ])

      render(<Home />)

      const plan = panel("Independence")
      expect(
        plan.getByRole("heading", { level: 2, name: "Can I stop working?" }),
      ).toBeInTheDocument()
      expect(
        plan.getByText("Your plan could not be worked out: down"),
      ).toBeInTheDocument()
      expect(plan.getByRole("link", { name: /Your path/ })).toHaveAttribute(
        "href",
        "/independence?view=plan",
      )
      expect(screen.getByRole("region", { name: "Wealth" })).toHaveTextContent(
        "$1,284,300",
      )
    })

    it("links on to the path, the records and the retirement age", () => {
      mockApi(SET_UP)

      render(<Home />)

      const plan = panel("Independence")
      expect(plan.getByRole("link", { name: /Your path/ })).toHaveAttribute(
        "href",
        "/independence?view=plan",
      )
      expect(
        plan.getByRole("link", { name: /Payslips and spending/ }),
      ).toHaveAttribute("href", "/records")
      expect(
        plan.getByRole("link", { name: /Change your retirement age/ }),
      ).toHaveAttribute("href", "/independence?view=profile")
    })
  })

  describe("what needs the user", () => {
    it("says nothing is needed in a panel with nothing waiting", () => {
      mockApi(SET_UP)

      render(<Home />)

      expect(
        panel("Wealth").getByText("Nothing needed here."),
      ).toBeInTheDocument()
      expect(
        panel("Independence").getByText("Nothing needed here."),
      ).toBeInTheDocument()
      expect(primaryActions()).toEqual([])
    })

    it("puts proposed transactions under wealth", () => {
      mockApi(NEEDS_EVERYTHING)

      render(<Home />)

      const wealth = panel("Wealth")
      expect(
        wealth.getByText("Review 4 transactions we found for you"),
      ).toBeInTheDocument()
      expect(wealth.getByRole("link", { name: "Review" })).toHaveAttribute(
        "href",
        "/trns/proposed",
      )
      expect(wealth.queryByText(/Finish confirming/)).not.toBeInTheDocument()
      expect(wealth.queryByText("Nothing needed here.")).not.toBeInTheDocument()
    })

    it("puts statements and the payslip under independence", () => {
      mockApi(NEEDS_EVERYTHING)

      render(<Home />)

      const plan = panel("Independence")
      expect(
        plan.getByText(
          "Finish confirming your DBS November 2026 card statement",
        ),
      ).toBeInTheDocument()
      expect(
        plan.getByText(
          "36 of 48 lines confirmed. None of its spend counts in your plan until the last line is confirmed.",
        ),
      ).toBeInTheDocument()
      expect(
        plan.getByText(
          `Enter your payslip for ${formatDate("2026-12-25", { day: "numeric", month: "long" })}`,
        ),
      ).toBeInTheDocument()
      expect(plan.queryByText(/transactions we found/)).not.toBeInTheDocument()
    })

    it("makes only the first button of each panel primary", () => {
      mockApi(NEEDS_EVERYTHING)

      render(<Home />)

      expect(primaryActions().map((el) => el.textContent)).toEqual([
        "Review",
        "Continue",
      ])
    })

    it("opens the spend dialog on its Statement tab to continue a statement", () => {
      mockApi({
        ...SET_UP,
        [spendStatementsKey]: { data: [UNCONFIRMED_STATEMENT] },
      })

      render(<Home />)
      fireEvent.click(screen.getByRole("button", { name: "Continue" }))

      expect(
        screen.getByRole("dialog", { name: "Statement" }),
      ).toBeInTheDocument()
    })

    it("opens the spend dialog on the statement the item names", () => {
      mockApi({
        ...SET_UP,
        [spendStatementsKey]: {
          data: [
            UNCONFIRMED_STATEMENT,
            { ...UNCONFIRMED_STATEMENT, id: "st-2", kind: "BANK" },
          ],
        },
      })

      render(<Home />)
      fireEvent.click(screen.getAllByRole("button", { name: "Continue" })[1])

      expect(screen.getByRole("dialog", { name: "Statement" })).toHaveAttribute(
        "data-statement",
        "BANK:st-2",
      )
    })

    it("names no statement when the spend dialog opens to log a month", () => {
      mockApi({ ...NEW_USER, [portfoliosKey]: { data: [{ id: "pf-0" }] } })

      render(<Home />)
      fireEvent.click(
        screen.getByRole("button", { name: "Log this month's spending" }),
      )

      expect(
        screen.getByRole("dialog", { name: "Monthly Spend" }),
      ).not.toHaveAttribute("data-statement")
    })

    it("opens the payslip dialog when a payslip is due", () => {
      mockApi({
        ...SET_UP,
        [workScenariosKey]: {
          data: [
            makeWorkScenario({
              payslipTemplate: makePayslipTemplate({ payDate: "2026-12-25" }),
            }),
          ],
        },
      })

      render(<Home />)
      fireEvent.click(screen.getByRole("button", { name: "Enter payslip" }))

      expect(
        screen.getByRole("dialog", { name: "Payslip" }),
      ).toBeInTheDocument()
    })

    it("asks for no payslip a recurring payslip will post", () => {
      mockApi({
        ...SET_UP,
        [recurringPayslipKey]: { data: { id: "rp-1", dayOfMonth: 25 } },
        [workScenariosKey]: {
          data: [
            makeWorkScenario({
              payslipTemplate: makePayslipTemplate({ payDate: "2026-12-25" }),
            }),
          ],
        },
      })

      render(<Home />)

      expect(
        panel("Independence").getByText("Nothing needed here."),
      ).toBeInTheDocument()
    })
  })

  it("offers Invest in a strip under the panels", () => {
    mockApi(SET_UP)

    render(<Home />)

    expect(
      panel("Invest").getByRole("link", { name: "Open Invest" }),
    ).toHaveAttribute("href", "/rebalance/models")
  })
})
