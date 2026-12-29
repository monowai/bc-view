import React from "react"
import { render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import type { CompositeProjectionResult } from "types/independence"
import {
  makeCompositeCtx,
  makePropertyChoice,
} from "@test-fixtures/independence"
import {
  CompositeProjectionProvider,
  type CompositeProjectionValue,
} from "../CompositeProjectionContext"
import PlanVerdict from "../PlanVerdict"

jest.mock("@hooks/usePrivacyMode", () => ({
  usePrivacyMode: jest.fn(() => ({ hideValues: false })),
}))

const row = (age: number, endingBalance: number): never =>
  ({ age, endingBalance }) as never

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
      row(61, 1_900_000),
      row(62, 2_000_000),
      row(63, 2_100_000),
    ],
    warnings: [],
    ...overrides,
  }) as CompositeProjectionResult

const makeCtx = (
  overrides: Partial<CompositeProjectionValue> = {},
): CompositeProjectionValue =>
  makeCompositeCtx({
    displayCurrency: "SGD",
    currentAge: 59,
    projection: projection(),
    ...overrides,
  })

function renderWithCtx(
  ctxOverrides: Partial<CompositeProjectionValue> = {},
): void {
  render(
    <CompositeProjectionProvider value={makeCtx(ctxOverrides)}>
      <PlanVerdict />
    </CompositeProjectionProvider>,
  )
}

describe("PlanVerdict target ending balance", () => {
  it("renders nothing when the projection carries no target", () => {
    renderWithCtx({ projection: projection() })

    expect(screen.queryByText(/target ending balance/i)).not.toBeInTheDocument()
  })

  it("labels the amounts with the currency they are in, not the one just chosen", () => {
    renderWithCtx({
      displayCurrency: "NZD",
      projection: projection({
        targetBalance: 500_000,
        surplusOrDeficit: 120_000,
      }),
    })
    expect(screen.getByText(/target ending balance/i)).toHaveTextContent(
      "S$500K",
    )
    expect(screen.queryByText(/NZ\$/)).not.toBeInTheDocument()
  })

  it("shows a green surplus line when the balance clears the target", () => {
    renderWithCtx({
      projection: projection({
        targetBalance: 500_000,
        surplusOrDeficit: 120_000,
      }),
    })

    const line = screen.getByText(/target ending balance/i)
    expect(line).toHaveTextContent("Target ending balance S$500K")
    expect(line).toHaveTextContent("Surplus S$120K")
    expect(line).toHaveClass("text-green-700")
  })

  it("shows a red shortfall line when the balance misses the target", () => {
    renderWithCtx({
      projection: projection({
        targetBalance: 500_000,
        surplusOrDeficit: -75_000,
      }),
    })

    const line = screen.getByText(/target ending balance/i)
    expect(line).toHaveTextContent("Target ending balance S$500K")
    expect(line).toHaveTextContent("Shortfall S$75K")
    expect(line).toHaveClass("text-red-700")
  })

  it("renders nothing in privacy mode, not just masked amounts", () => {
    // Masking only the amounts still leaks the outcome: the word
    // "Surplus"/"Shortfall" and its green/red colour say whether the plan
    // clears the target even with the figures replaced by "****"
    // (OCR #4114035787). The whole line has to disappear.
    jest
      .requireMock("@hooks/usePrivacyMode")
      .usePrivacyMode.mockReturnValueOnce({ hideValues: true })

    renderWithCtx({
      projection: projection({
        targetBalance: 500_000,
        surplusOrDeficit: 120_000,
      }),
    })

    expect(screen.queryByText(/target ending balance/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/surplus/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/shortfall/i)).not.toBeInTheDocument()
  })
})

describe("PlanVerdict dip below the target", () => {
  const dipping = projection({
    yearlyProjections: [
      row(61, 1_900_000),
      row(73, 1_850_000),
      row(74, 1_700_000),
      row(90, 400_000),
    ],
  })

  it("names the age the balance falls back under the target", () => {
    renderWithCtx({ projection: dipping })

    expect(
      screen.getByText(/from age 74 your balance sits below the target/i),
    ).toBeInTheDocument()
  })

  it("hides the dip age in privacy mode", () => {
    // An age is half the disclosure: "below the target from 74" says as much
    // about this owner's money as the balance does.
    jest
      .requireMock("@hooks/usePrivacyMode")
      .usePrivacyMode.mockReturnValueOnce({ hideValues: true })

    renderWithCtx({ projection: dipping })

    expect(screen.queryByText(/age 74/i)).not.toBeInTheDocument()
  })

  it("names the age the plan sells the property", () => {
    renderWithCtx({ projection: projection({ liquidationAge: 80 }) })

    expect(
      screen.getByText("Your home is sold at 80 to cover spending."),
    ).toBeInTheDocument()
  })

  const runsOut = projection({
    isSustainable: false,
    depletionAge: 63,
    yearlyProjections: [
      { ...(row(63, 0) as object), housingValue: 500_000, propertySales: [] },
    ] as never,
  })

  it("says the home is kept when money runs out and it is never sold", () => {
    renderWithCtx({
      projection: runsOut,
      property: makePropertyChoice({ neverSell: true }),
    })
    expect(
      screen.getByText("Your money runs out at age 63."),
    ).toBeInTheDocument()
    expect(screen.getByText("Your home is kept.")).toBeInTheDocument()
  })

  it("hides what happens to the home in privacy mode", () => {
    jest
      .requireMock("@hooks/usePrivacyMode")
      .usePrivacyMode.mockReturnValueOnce({ hideValues: true })
    renderWithCtx({ projection: projection({ liquidationAge: 80 }) })
    expect(screen.queryByText(/your home/i)).not.toBeInTheDocument()
  })
})

describe("PlanVerdict milestone tile", () => {
  it("says you are already there when today's wealth is past the target", () => {
    // The crossing age is scanned over drawdown rows only, and those start at
    // the plan's retirement age. Someone already over the FI number therefore
    // matches on the very first row, and the tile would report when the plan
    // starts — "2 years from now" — while the tile beside it says "You're
    // over by S$619K". Two tiles, one plan, opposite answers.
    renderWithCtx({
      projection: projection({ liquidAssets: 2_429_000 }),
    })

    expect(screen.getByText("You're over by")).toBeInTheDocument()
    expect(screen.getByText("already past the target")).toBeInTheDocument()
    expect(screen.getByText("today")).toBeInTheDocument()
    expect(screen.queryByText(/years? from now/)).not.toBeInTheDocument()
    expect(screen.queryByText("age 61")).not.toBeInTheDocument()
  })

  it("still counts the years when the target is not met yet", () => {
    renderWithCtx({
      projection: projection({
        liquidAssets: 500_000,
        yearlyProjections: [
          row(61, 1_000_000),
          row(62, 1_900_000),
          row(63, 2_000_000),
        ] as never,
      }),
    })

    expect(screen.getByText("Still to save")).toBeInTheDocument()
    expect(screen.getByText("age 62")).toBeInTheDocument()
    expect(screen.getByText("3 years from now")).toBeInTheDocument()
  })

  it("falls back to the runway when the balance never reaches the target", () => {
    renderWithCtx({
      projection: projection({
        liquidAssets: 500_000,
        runwayYears: 22,
        yearlyProjections: [row(61, 100_000), row(62, 50_000)] as never,
      }),
    })

    expect(screen.getByText("Money lasts")).toBeInTheDocument()
    expect(screen.getByText("22 yrs")).toBeInTheDocument()
  })
})

describe("PlanVerdict for a retired owner", () => {
  const retired = (
    overrides: Partial<CompositeProjectionResult> = {},
  ): CompositeProjectionResult =>
    projection({
      liquidAssets: 1_300_000,
      fiNumber: 1_310_000,
      currentAge: 60,
      retirementAge: 58,
      plannedAnnualDraw: 52_000,
      yearlyProjections: [row(60, 1_290_000), row(75, 1_320_000)],
      ...overrides,
    })

  it("frames the tiles as drawdown, not saving toward a target", () => {
    renderWithCtx({ currentAge: 60, projection: retired() })

    expect(screen.getByText("Target to retire on")).toBeInTheDocument()
    expect(screen.getByText("Planned draw this year")).toBeInTheDocument()
    expect(screen.getByText("S$52K")).toBeInTheDocument()
    expect(screen.getByText("4.0% of liquid")).toBeInTheDocument()
    expect(screen.getByText("Retired")).toBeInTheDocument()
    expect(screen.getByText("since 58")).toBeInTheDocument()
    expect(screen.getByText("2 years ago")).toBeInTheDocument()
    expect(screen.queryByText("Still to save")).not.toBeInTheDocument()
    expect(screen.queryByText("You get there at")).not.toBeInTheDocument()
  })

  it("hides the draw rate in privacy mode", () => {
    jest
      .requireMock("@hooks/usePrivacyMode")
      .usePrivacyMode.mockReturnValue({ hideValues: true })
    try {
      renderWithCtx({ currentAge: 60, projection: retired() })

      expect(screen.queryByText(/% of liquid/)).not.toBeInTheDocument()
      expect(screen.getByText("from liquid assets")).toBeInTheDocument()
    } finally {
      jest
        .requireMock("@hooks/usePrivacyMode")
        .usePrivacyMode.mockReturnValue({ hideValues: false })
    }
  })

  it("says this year when the owner retired this year", () => {
    renderWithCtx({
      currentAge: 60,
      projection: retired({ retirementAge: 60 }),
    })

    expect(screen.getByText("since 60")).toBeInTheDocument()
    expect(screen.getByText("this year")).toBeInTheDocument()
  })

  it("keeps the saving tiles while the owner is short of their retirement age", () => {
    renderWithCtx({
      currentAge: 59,
      projection: retired({
        currentAge: 59,
        retirementAge: 65,
        plannedAnnualDraw: undefined,
      }),
    })

    expect(screen.getByText("Still to save")).toBeInTheDocument()
    expect(screen.queryByText("Planned draw this year")).not.toBeInTheDocument()
  })
})

describe("PlanVerdict for a retired owner without a planned draw", () => {
  it("shows a dash rather than a zero draw", () => {
    renderWithCtx({
      currentAge: 66,
      projection: projection({
        currentAge: 66,
        retirementAge: 65,
        plannedAnnualDraw: undefined,
      }),
    })

    const tile = screen.getByText("from liquid assets").parentElement
    expect(tile).toHaveTextContent("Planned draw this year")
    expect(tile).toHaveTextContent("—")
    expect(tile).not.toHaveTextContent("S$0")
  })
})

describe("PlanVerdict with svc-retire's own age", () => {
  it("shows its age and years, not those of today's number", () => {
    renderWithCtx({
      projection: projection({ fiAchievementAge: 64, realYearsToFi: 5 }),
    })
    expect(screen.getByText("age 64")).toBeInTheDocument()
    expect(screen.getByText("5 years from now")).toBeInTheDocument()
  })

  it("shows a dash for years that contradict the age", () => {
    renderWithCtx({
      projection: projection({ fiAchievementAge: 64, realYearsToFi: 11 }),
    })
    expect(screen.getByText("age 64")).toBeInTheDocument()
    expect(screen.getByText("– years from now")).toBeInTheDocument()
  })
})
