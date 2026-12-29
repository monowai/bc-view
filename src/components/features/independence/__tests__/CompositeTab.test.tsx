import React from "react"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import CompositeTab from "../CompositeTab"
import type {
  CompositeProjectionResult,
  UserIndependenceSettings,
} from "types/independence"
import { fixtureMonteCarloResult } from "../__fixtures__/monteCarloResult"
import { VALUATION_NOT_KNOWN } from "@lib/independence/compositeOutlook"
import { makePlan, makePropertyChoice } from "@test-fixtures/independence"

// Mock recharts: in JSDOM the real ResponsiveContainer has width/height 0
// and logs "The width(-1) and height(-1) of chart should be greater than 0".
// Rendering the chart as <svg> with <g> children also keeps the camelCase
// SVG tags (<defs>, <linearGradient>, <stop>) in a valid SVG context so
// React doesn't warn about their casing.
jest.mock("recharts", () => ({
  ComposedChart: ({ children }: { children: React.ReactNode }) => (
    <svg data-testid="composed-chart">{children}</svg>
  ),
  Area: () => <g />,
  Line: () => <g />,
  XAxis: () => <g />,
  YAxis: () => <g />,
  CartesianGrid: () => <g />,
  Tooltip: () => <g />,
  Legend: () => <g />,
  ReferenceLine: () => <g />,
  ReferenceArea: () => <g />,
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
    <div style={{ width: 800, height: 400 }}>{children}</div>
  ),
}))

// Mock the hooks
jest.mock("@components/features/independence/useCompositeProjection", () => ({
  useCompositeProjection: jest.fn(() => ({
    phases: [
      { planId: "p1", fromAge: 60, toAge: 75 },
      { planId: "p2", fromAge: 75 },
    ],
    setPhases: jest.fn(),
    displayCurrency: "SGD",
    setDisplayCurrency: jest.fn(),
    excludedPlanIds: new Set(),
    toggleExclusion: jest.fn(),
    projection: undefined,
    scenarios: undefined,
    isLoading: false,
    error: null,
  })),
}))

jest.mock("@hooks/usePrivacyMode", () => ({
  usePrivacyMode: jest.fn(() => ({ hideValues: false })),
}))

jest.mock("@components/features/independence/useIndependenceSettings", () => ({
  useIndependenceSettings: () => ({
    settings: { yearOfBirth: 1970, lifeExpectancy: 90 },
    isLoading: false,
    settingsError: undefined,
    updateSettings: jest.fn(),
    mutateSettings: jest.fn(),
  }),
}))

// Its own wiring (debounced single-field PATCH, provenance echo) is covered
// by JourneyAssumptionsSection.test; here we only assert the mode renders it.
jest.mock(
  "@components/features/independence/composite/tabs/JourneyAssumptionsSection",
  () => ({
    __esModule: true,
    default: (): React.ReactElement => (
      <div data-testid="journey-assumptions-section" />
    ),
  }),
)

jest.mock(
  "@components/features/independence/useCompositeMonteCarloSimulation",
  () => ({
    __esModule: true,
    default: jest.fn(() => ({
      result: null,
      isRunning: false,
      error: null,
      runSimulation: jest.fn(),
    })),
    useCompositeMonteCarloSimulation: jest.fn(() => ({
      result: null,
      isRunning: false,
      error: null,
      runSimulation: jest.fn(),
    })),
  }),
)

const settings: UserIndependenceSettings = {
  id: "s1",
  ownerId: "owner-1",
  yearOfBirth: 1970,
  lifeExpectancy: 90,
  createdDate: "2025-01-01",
  updatedDate: "2025-01-01",
}

function makeProjection(): CompositeProjectionResult {
  return {
    yearlyProjections: [
      {
        year: 2030,
        age: 60,
        planId: "p1",
        planName: "Asia Plan",
        startingBalance: 100000,
        endingBalance: 105000,
        totalWealth: 150000,
        income: 12000,
        expenses: 7000,
      },
      {
        year: 2031,
        age: 61,
        planId: "p1",
        planName: "Asia Plan",
        startingBalance: 105000,
        endingBalance: 110000,
        totalWealth: 155000,
        income: 12000,
        expenses: 7000,
      },
    ],
    phases: [{ planId: "p1", planName: "Asia Plan", fromAge: 60, toAge: 75 }],
    isSustainable: true,
    depletionAge: null,
    runwayYears: 30,
  } as unknown as CompositeProjectionResult
}

describe("CompositeTab", () => {
  const plans = [
    makePlan({ id: "p1", name: "Asia Plan", isPrimary: true }),
    makePlan({ id: "p2", name: "Europe Plan" }),
  ]

  const mockProjection = (overrides: Record<string, unknown> = {}): void => {
    const { useCompositeProjection } = jest.requireMock(
      "@components/features/independence/useCompositeProjection",
    )
    useCompositeProjection.mockReturnValue({
      phases: [
        { planId: "p1", fromAge: 60, toAge: 75 },
        { planId: "p2", fromAge: 75 },
      ],
      setPhases: jest.fn(),
      displayCurrency: "SGD",
      setDisplayCurrency: jest.fn(),
      excludedPlanIds: new Set(),
      toggleExclusion: jest.fn(),
      compositeWorkScenarioId: undefined,
      setCompositeWorkScenarioId: jest.fn(),
      refreshProjection: jest.fn(),
      property: makePropertyChoice(),
      currentAge: 58,
      projection: undefined,
      scenarios: undefined,
      isLoading: false,
      isSettled: true,
      error: null,
      ...overrides,
    })
  }

  beforeEach(() => mockProjection())

  it("leads with the verdict, not with a tab bar", () => {
    // The old shape put seven sub-tabs above everything and landed on a list
    // of spending boards; whether the plan worked was four tabs away.
    mockProjection({ projection: makeProjection() })
    render(<CompositeTab plans={plans} settings={settings} />)

    expect(
      screen.getByRole("heading", { name: /Your money lasts to age/ }),
    ).toBeInTheDocument()
    expect(screen.queryAllByRole("tab")).toHaveLength(0)
  })

  it("states the verdict in the reader's words and backs it with numbers", () => {
    mockProjection({ projection: makeProjection() })
    render(<CompositeTab plans={plans} settings={settings} />)

    expect(screen.getByText("Your money lasts to age 61.")).toBeInTheDocument()
    expect(screen.getByText("Holds up")).toBeInTheDocument()
    expect(screen.getByText("Target to retire on")).toBeInTheDocument()
  })

  it("pairs the verdict status with a word, never colour alone", () => {
    mockProjection({
      projection: {
        ...makeProjection(),
        isSustainable: false,
        depletionAge: 78,
      } as never,
    })
    render(<CompositeTab plans={plans} settings={settings} />)

    expect(
      screen.getByText("Your money runs out at age 78."),
    ).toBeInTheDocument()
    expect(screen.getByText("Needs a look")).toBeInTheDocument()
  })

  it("offers one chart with two lenses instead of three chart tabs", async () => {
    mockProjection({ projection: makeProjection() })
    render(<CompositeTab plans={plans} settings={settings} />)

    const lasts = screen.getByRole("button", { name: "Will it last?" })
    const madeOf = screen.getByRole("button", { name: "What it's made of" })
    expect(lasts).toHaveAttribute("aria-pressed", "true")
    expect(madeOf).toHaveAttribute("aria-pressed", "false")

    await userEvent.click(madeOf)
    expect(madeOf).toHaveAttribute("aria-pressed", "true")
    expect(lasts).toHaveAttribute("aria-pressed", "false")
  })

  it("attaches the stress test to the chart it changes", () => {
    mockProjection({ projection: makeProjection() })
    render(<CompositeTab plans={plans} settings={settings} />)

    // Previously its own tab, running the same simulation as the FI tab with
    // a second, independent iteration picker.
    expect(screen.getByText("Test it against bad markets")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Run the test" }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole("combobox")).toHaveLength(1)
  })

  describe("the property choice", () => {
    const tick = (): HTMLElement =>
      screen.getByRole("checkbox", {
        name: /never sell my property to cover spending/i,
      })

    const mockStressTest = (result: unknown): jest.Mock => {
      const runSimulation = jest.fn()
      jest
        .requireMock(
          "@components/features/independence/useCompositeMonteCarloSimulation",
        )
        .useCompositeMonteCarloSimulation.mockReturnValue({
          result,
          neverSellIlliquid: false,
          isRunning: false,
          error: null,
          runSimulation,
        })
      return runSimulation
    }
    afterEach(() => mockStressTest(null))

    it("is one tick, above both the projection's chart and the stress test", () => {
      mockProjection({
        projection: makeProjection(),
        property: makePropertyChoice({ neverSell: true }),
      })
      render(<CompositeTab plans={plans} settings={settings} />)

      expect(tick()).toBeChecked()
      expect(screen.getAllByRole("checkbox")).toHaveLength(1)
      expect(
        tick().compareDocumentPosition(
          screen.getByText("Your wealth over time"),
        ),
      ).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    })

    it("runs a stress test already on the page again", async () => {
      const setNeverSell = jest.fn()
      const runSimulation = mockStressTest(fixtureMonteCarloResult)
      mockProjection({
        projection: makeProjection(),
        property: makePropertyChoice({ setNeverSell }),
      })
      render(<CompositeTab plans={plans} settings={settings} />)
      await userEvent.click(tick())

      expect(setNeverSell).toHaveBeenCalledWith(true)
      expect(runSimulation).toHaveBeenCalledTimes(1)
      expect(runSimulation).toHaveBeenCalledWith(
        expect.objectContaining({
          iterations: fixtureMonteCarloResult.iterations,
          neverSellIlliquid: true,
        }),
      )
    })

    it("runs no stress test nobody asked for", async () => {
      const runSimulation = mockStressTest(null)
      mockProjection({ projection: makeProjection() })
      render(<CompositeTab plans={plans} settings={settings} />)
      await userEvent.click(tick())
      expect(runSimulation).not.toHaveBeenCalled()
    })

    it("says when it could not be saved", () => {
      mockProjection({
        projection: makeProjection(),
        property: makePropertyChoice({ saveFailed: true }),
      })
      render(<CompositeTab plans={plans} settings={settings} />)
      expect(screen.getByRole("alert")).toHaveTextContent(/could not be saved/)
    })
  })

  it("keeps the year-by-year ledger closed until asked for", () => {
    mockProjection({ projection: makeProjection() })
    const { container } = render(
      <CompositeTab plans={plans} settings={settings} />,
    )

    const disclosure = container.querySelector("details")
    expect(disclosure).not.toBeNull()
    expect(disclosure).not.toHaveAttribute("open")
    expect(
      screen.getByText("Show the year-by-year numbers"),
    ).toBeInTheDocument()
  })

  it("says what is missing rather than rendering an empty page", () => {
    // With no stages useCompositeProjection returns early without setting an
    // error, so every section rendered null and the page went silent.
    mockProjection({ phases: [], projection: undefined })
    render(<CompositeTab plans={plans} settings={settings} />)

    expect(screen.getByText("Nothing to project yet")).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: /Set up your stages/ }),
    ).toBeInTheDocument()
  })

  it("owns up when stages exist but no projection came back", () => {
    mockProjection({ projection: undefined })
    render(<CompositeTab plans={plans} settings={settings} />)

    expect(
      screen.getByText(/couldn't work out your projection/),
    ).toBeInTheDocument()
  })

  it("waits rather than claiming failure while the projection is still coming", () => {
    // `setIsLoading(true)` lives inside the fetch debounce, so between seeding
    // the phases and the timer firing there is a window with no projection and
    // nothing marked in flight. That window rendered "we couldn't work out
    // your projection" — a failure notice for a request that had not been
    // made yet.
    mockProjection({ isSettled: false, projection: undefined })
    render(<CompositeTab plans={plans} settings={settings} />)

    expect(
      screen.queryByText(/couldn't work out your projection/),
    ).not.toBeInTheDocument()
    expect(screen.getByRole("status")).toBeInTheDocument()
  })

  it("does not claim there is nothing to project before the plan has been read", () => {
    // Phases are empty until the journey is seeded, which is a state the
    // reader should never be shown — it accuses them of an unbuilt plan.
    mockProjection({ isSettled: false, phases: [], projection: undefined })
    render(<CompositeTab plans={plans} settings={settings} />)

    expect(screen.queryByText("Nothing to project yet")).not.toBeInTheDocument()
  })

  it.each(["plan", "stages"] as const)(
    "asks for the date of birth the stages need, in %s mode",
    (mode) => {
      mockProjection({ phases: [], needsBirthDate: true })
      render(<CompositeTab plans={plans} settings={settings} mode={mode} />)
      expect(
        screen.getByRole("link", { name: /Set date of birth/ }),
      ).toHaveAttribute("href", "/independence?view=profile")
      expect(
        screen.queryByText(/Nothing to project yet|No stages yet/),
      ).not.toBeInTheDocument()
    },
  )

  it("surfaces a projection error", () => {
    mockProjection({ error: new Error("svc-retire said no") })
    render(<CompositeTab plans={plans} settings={settings} />)
    expect(screen.getByText("svc-retire said no")).toBeInTheDocument()
  })

  it("renders settings in setup mode, never alongside the charts", () => {
    mockProjection({ projection: makeProjection() })
    const { rerender } = render(
      <CompositeTab plans={plans} settings={settings} mode="plan" />,
    )
    expect(screen.queryByTestId("phases-layout")).not.toBeInTheDocument()

    rerender(<CompositeTab plans={plans} settings={settings} mode="stages" />)
    expect(screen.getByTestId("phases-layout")).toBeInTheDocument()
    expect(screen.queryByText(/Your money lasts/)).not.toBeInTheDocument()
  })

  it("hides the age as well as the amounts in privacy mode", () => {
    // Masking only the headline left the depletion/FI age in plain sight in
    // the supporting sentence and the milestone tile — an age discloses as
    // much to a shoulder-surfer as a balance does.
    const { usePrivacyMode } = jest.requireMock("@hooks/usePrivacyMode")
    usePrivacyMode.mockReturnValue({ hideValues: true })
    mockProjection({
      projection: {
        ...makeProjection(),
        isSustainable: false,
        depletionAge: 78,
      } as never,
    })
    render(<CompositeTab plans={plans} settings={settings} />)

    expect(screen.queryByText(/age 78/)).not.toBeInTheDocument()
    expect(screen.queryByText(/runs out at age/)).not.toBeInTheDocument()
    expect(screen.getByText("Your plan is hidden.")).toBeInTheDocument()

    usePrivacyMode.mockReturnValue({ hideValues: false })
  })

  it("renders the journey assumptions editor in assumptions mode only", () => {
    mockProjection({ projection: makeProjection() })
    const { rerender } = render(
      <CompositeTab plans={plans} settings={settings} mode="plan" />,
    )
    expect(
      screen.queryByTestId("journey-assumptions-section"),
    ).not.toBeInTheDocument()

    rerender(
      <CompositeTab plans={plans} settings={settings} mode="assumptions" />,
    )
    expect(
      screen.getByTestId("journey-assumptions-section"),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Your money lasts/)).not.toBeInTheDocument()
  })

  it("carries no composite narrative field", () => {
    // Narrative belongs to each phase's own plan, not the composite.
    render(<CompositeTab plans={plans} settings={settings} />)
    expect(screen.queryByText(/Plan narrative/)).not.toBeInTheDocument()
    expect(document.querySelector("textarea")).toBeNull()
  })

  it("shows no verdict or years when the plan was worked out without what is held", () => {
    const { useCompositeProjection } = jest.requireMock(
      "@components/features/independence/useCompositeProjection",
    )
    ;(useCompositeProjection as jest.Mock).mockReturnValue({
      phases: [{ planId: "p1", fromAge: 60 }],
      displayCurrency: "SGD",
      excludedPlanIds: new Set(),
      projection: {
        ...makeProjection(),
        isSustainable: false,
        depletionAge: 60,
        warnings: ["VALUATION_UNAVAILABLE"],
      },
      isLoading: false,
      isSettled: true,
      error: null,
    })
    render(<CompositeTab plans={[makePlan()]} settings={settings} />)

    expect(screen.getByRole("alert")).toHaveTextContent(VALUATION_NOT_KNOWN)
    expect(screen.queryByText(/runs out/)).not.toBeInTheDocument()
    expect(screen.queryByText(/year-by-year/)).not.toBeInTheDocument()
  })

  it("keeps the verdict and names what it was worked out without", () => {
    const { useCompositeProjection } = jest.requireMock(
      "@components/features/independence/useCompositeProjection",
    )
    ;(useCompositeProjection as jest.Mock).mockReturnValue({
      phases: [{ planId: "p1", fromAge: 60 }],
      displayCurrency: "SGD",
      excludedPlanIds: new Set(),
      projection: {
        ...makeProjection(),
        leftOut: [
          { assetId: "a", code: "ACME", name: "Acme", reason: "NO_PRICE" },
        ],
        warnings: ["A_LATER_CODE"],
        unreachedSales: [
          { planId: "p1", assetId: "a1", disposalAge: 97, description: "Home" },
        ],
      },
      isLoading: false,
      isSettled: true,
      error: null,
    })
    render(<CompositeTab plans={[makePlan()]} settings={settings} />)

    expect(screen.getByRole("alert")).toHaveTextContent("without Acme")
    expect(screen.getByRole("alert")).toHaveTextContent("could not be loaded")
    expect(screen.getByRole("alert")).toHaveTextContent(
      "sale of Home at age 97",
    )
    expect(screen.getByText(/year-by-year/)).toBeInTheDocument()
  })
})
