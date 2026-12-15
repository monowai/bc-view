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

// The dialogs load their own data; here only whether one opened matters.
jest.mock("@components/features/independence/PayslipModal", () => ({
  __esModule: true,
  default: ({ modalOpen }: { modalOpen: boolean }) =>
    modalOpen ? <div role="dialog" aria-label="Payslip" /> : null,
}))

jest.mock("@components/features/wealth/SpendLogDialog", () => ({
  __esModule: true,
  default: ({ initialTab }: { initialTab?: string }) => (
    <div
      role="dialog"
      aria-label={initialTab === "statement" ? "Statement" : "Monthly Spend"}
    />
  ),
}))

import Home from "@pages/index"
import { portfoliosKey } from "@utils/api/fetchHelper"
import { payslipsKey, recurringPayslipKey } from "@utils/api/client/payslips"
import {
  independencePlansKey,
  independenceSettingsKey,
  spendStatementsKey,
  workScenariosKey,
} from "@utils/api/client/independence"
import { proposedCountKey } from "@utils/api/client/trns"
import {
  makeIndependenceSettings,
  makeJourney,
  makePayslipTemplate,
  makeSpendMonthSummary,
  makeWorkScenario,
} from "@test-fixtures/independence"
import { makePayslip } from "@test-fixtures/payslip"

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
}

/** Steps 1 to 3 done and nothing waiting. */
const SET_UP: Api = {
  ...NEW_USER,
  [portfoliosKey]: { data: [{ id: "pf-0" }] },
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
  ;(useSwr as jest.Mock).mockImplementation((key: string | null) => {
    const path = key?.split("?from=")[0] ?? ""
    return {
      data: api[key ?? ""] ?? api[path],
      error: failing.includes(path) ? new Error("down") : undefined,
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

  it("says so when progress could not be loaded, and claims no step", () => {
    mockApi({ ...NEW_USER, [workScenariosKey]: undefined }, [workScenariosKey])

    render(<Home />)

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load where you are up to. Try again later.",
    )
    expect(screen.queryByText(/You are on step/)).not.toBeInTheDocument()
  })
})

describe("/ — today's list, once set up", () => {
  beforeEach(resetPage)

  it("is up to date with nothing waiting, and shows no path", () => {
    mockApi(SET_UP)

    render(<Home />)

    expect(
      screen.getByRole("heading", { level: 1, name: "You're up to date" }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/You are on step/)).not.toBeInTheDocument()
    expect(
      screen.queryByRole("list", { name: "What needs you" }),
    ).not.toBeInTheDocument()
    expect(primaryActions()).toEqual([])
  })

  it("lists what needs the user, the first item alone with the primary button", () => {
    mockApi({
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
    })

    render(<Home />)

    expect(
      screen.getByRole("heading", { level: 1, name: "3 things need you" }),
    ).toBeInTheDocument()
    const list = within(screen.getByRole("list", { name: "What needs you" }))
    expect(
      list.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual([
      "Finish confirming your DBS November 2026 card statement",
      "Review 4 transactions we found for you",
      "Enter your payslip for 25 December",
    ])
    expect(
      screen.getByText(
        "36 of 48 lines confirmed. None of its spend counts in your plan until the last line is confirmed.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Review" })).toHaveAttribute(
      "href",
      "/trns/proposed",
    )
    expect(primaryActions().map((el) => el.textContent)).toEqual(["Continue"])
  })

  it("opens the spend dialog on its Statement tab to continue a statement", () => {
    mockApi({
      ...SET_UP,
      [spendStatementsKey]: { data: [UNCONFIRMED_STATEMENT] },
    })

    render(<Home />)

    expect(
      screen.getByRole("heading", { level: 1, name: "1 thing needs you" }),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Continue" }))

    expect(
      screen.getByRole("dialog", { name: "Statement" }),
    ).toBeInTheDocument()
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

    expect(screen.getByRole("dialog", { name: "Payslip" })).toBeInTheDocument()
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
      screen.getByRole("heading", { level: 1, name: "You're up to date" }),
    ).toBeInTheDocument()
  })

  it("says where the user stands with links, and no figure", () => {
    mockApi(SET_UP)

    render(<Home />)

    const standing = within(
      screen.getByRole("region", { name: "Where you stand" }),
    )
    expect(
      standing.getByRole("link", { name: "Open net worth" }),
    ).toHaveAttribute("href", "/wealth")
    expect(
      standing.getByRole("link", { name: "Open your plan" }),
    ).toHaveAttribute("href", "/independence")
    expect(
      standing.getByRole("link", {
        name: "Test your plan against bad markets",
      }),
    ).toHaveAttribute("href", "/independence?view=plan")
    expect(standing.queryByText(/\d/)).not.toBeInTheDocument()
  })

  it("groups everything else by what the user wants to do", () => {
    mockApi(SET_UP)

    render(<Home />)

    const other = within(
      screen.getByRole("region", { name: "Something else?" }),
    )
    expect(
      other.getAllByRole("heading", { level: 3 }).map((h) => h.textContent),
    ).toEqual(["Record what happened", "Look something up", "Change the plan"])
    expect(
      other.getByRole("link", { name: "A broker statement" }),
    ).toHaveAttribute("href", "/brokers/import")

    fireEvent.click(other.getByRole("button", { name: "A card statement" }))

    expect(
      screen.getByRole("dialog", { name: "Statement" }),
    ).toBeInTheDocument()
  })
})
