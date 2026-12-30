import React from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import ScenarioBar from "../ScenarioBar"
import { DEFAULT_SCENARIO_STATE } from "../scenario/types"

jest.mock("@hooks/usePrivacyMode", () => ({
  usePrivacyMode: jest.fn(() => ({
    hideValues: false,
    toggleHideValues: jest.fn(),
  })),
}))

const baseScenario = {
  ...DEFAULT_SCENARIO_STATE,
  currentAge: 46,
  retirementAge: 60,
  lifeExpectancy: 92,
  monthlyExpenses: 4500,
  pensionMonthly: 800,
  socialSecurityMonthly: 0,
  otherIncomeMonthly: 200,
  inflation: 0.025,
}

const baseProps = {
  scenario: baseScenario,
  onScenarioChange: jest.fn(),
  onReset: jest.fn(),
  onSave: jest.fn(),
  isDirty: false,
  currency: "SGD",
  view: "FIRE" as const,
  onViewChange: jest.fn(),
  liquidRange: { actual: 250_000, least: 0 },
  planInflation: 0.025,
  planCashRate: 0.015,
  planEquityRate: 0.07,
  planCashAlloc: 1.0,
}

beforeEach(() => {
  baseProps.onScenarioChange.mockClear()
  baseProps.onReset.mockClear()
  baseProps.onSave.mockClear()
})

const liquidSlider = (): HTMLInputElement =>
  screen
    .getByText("Liquid Assets")
    .closest(".space-y-2")
    ?.querySelector('input[type="range"]') as HTMLInputElement

describe("ScenarioBar", () => {
  it("renders all slider labels when expanded", () => {
    render(<ScenarioBar {...baseProps} />)
    fireEvent.click(screen.getByRole("button", { name: /Show sliders/ }))
    for (const label of [
      "Retirement Age",
      "Life Expectancy",
      "Liquid Assets",
      "Monthly Expenses",
      "Expected Real Return",
      "Government Benefits",
      "Other Income",
      "Inflation",
      "Cash → Investments",
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
    expect(screen.queryByText("Pension / CPF")).not.toBeInTheDocument()
  })

  it("offers no liquid assets slider when they are not known", () => {
    render(<ScenarioBar {...baseProps} liquidRange={null} />)
    fireEvent.click(screen.getByRole("button", { name: /Show sliders/ }))
    expect(screen.queryByText("Liquid Assets")).not.toBeInTheDocument()
    expect(screen.getByText("Monthly Expenses")).toBeInTheDocument()
  })

  it("shows the Assumptions toggle label", () => {
    render(<ScenarioBar {...baseProps} />)
    expect(screen.getByText("Assumptions")).toBeInTheDocument()
  })

  it("collapses the slider grid by default and toggles open", () => {
    render(<ScenarioBar {...baseProps} />)
    expect(screen.queryByText("Retirement Age")).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: /Show sliders/ }))
    expect(screen.getByText("Retirement Age")).toBeInTheDocument()
  })

  it("shows a Modified badge when isDirty is true", () => {
    render(<ScenarioBar {...baseProps} isDirty />)
    expect(screen.getByText("Modified")).toBeInTheDocument()
  })

  it("disables Reset and hides Save when not dirty", () => {
    render(<ScenarioBar {...baseProps} />)
    expect(screen.getByRole("button", { name: /Reset/ })).toBeDisabled()
    expect(
      screen.queryByRole("button", { name: /Save Scenario/ }),
    ).not.toBeInTheDocument()
  })

  it("shows Save only once the scenario is dirty", () => {
    const { rerender } = render(<ScenarioBar {...baseProps} />)
    expect(
      screen.queryByRole("button", { name: /Save Scenario/ }),
    ).not.toBeInTheDocument()
    rerender(<ScenarioBar {...baseProps} isDirty />)
    expect(
      screen.getByRole("button", { name: /Save Scenario/ }),
    ).toBeInTheDocument()
  })

  it("calls onSave + onReset when buttons clicked while dirty", () => {
    render(<ScenarioBar {...baseProps} isDirty />)
    fireEvent.click(screen.getByRole("button", { name: /Reset/ }))
    expect(baseProps.onReset).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole("button", { name: /Save Scenario/ }))
    expect(baseProps.onSave).toHaveBeenCalledTimes(1)
  })

  it("writes liquidAssets=number when slider moves away from the real amount", () => {
    render(<ScenarioBar {...baseProps} />)
    fireEvent.click(screen.getByRole("button", { name: /Show sliders/ }))
    fireEvent.change(liquidSlider(), { target: { value: "200000" } })
    expect(baseProps.onScenarioChange).toHaveBeenCalledWith({
      liquidAssets: 200000,
    })
  })

  it("restores liquidAssets=null when the slider returns to the real amount", () => {
    const props = {
      ...baseProps,
      scenario: { ...baseScenario, liquidAssets: 100_000 },
    }
    render(<ScenarioBar {...props} />)
    fireEvent.click(screen.getByRole("button", { name: /Show sliders/ }))
    fireEvent.change(liquidSlider(), {
      target: { value: String(baseProps.liquidRange.actual) },
    })
    expect(props.onScenarioChange).toHaveBeenCalledWith({ liquidAssets: null })
  })

  it("starts the liquid assets at the least that can be asked", () => {
    render(
      <ScenarioBar
        {...baseProps}
        liquidRange={{ actual: 250_000, least: 40_000.5 }}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: /Show sliders/ }))
    const slider = liquidSlider()
    expect(slider.min).toBe("40000.5")
    expect(slider.closest(".space-y-2")).toHaveTextContent("SGD40,001")
  })

  it("takes the step nearest the real amount for the real amount", () => {
    // Steps of 5,000 from 0 pass 251,234.56 by.
    render(
      <ScenarioBar
        {...baseProps}
        scenario={{ ...baseScenario, liquidAssets: 300_000 }}
        liquidRange={{ actual: 251_234.56, least: 0 }}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: /Show sliders/ }))
    fireEvent.change(liquidSlider(), { target: { value: "251250" } })
    expect(baseProps.onScenarioChange).toHaveBeenCalledWith({
      liquidAssets: null,
    })
  })

  describe("Retirement Age slider", () => {
    const retirementSlider = (): HTMLInputElement =>
      screen
        .getByText("Retirement Age")
        .closest(".space-y-2")
        ?.querySelector('input[type="range"]') as HTMLInputElement

    it("starts after the current age for a user still working", () => {
      render(<ScenarioBar {...baseProps} />)
      fireEvent.click(screen.getByRole("button", { name: /Show sliders/ }))
      expect(retirementSlider().min).toBe("47")
    })

    it("reaches the retirement age of a user already retired", () => {
      const props = {
        ...baseProps,
        scenario: { ...baseScenario, currentAge: 66, retirementAge: 63 },
      }
      render(<ScenarioBar {...props} />)
      fireEvent.click(screen.getByRole("button", { name: /Show sliders/ }))
      expect(retirementSlider().min).toBe("40")
      expect(retirementSlider().value).toBe("63")
    })

    it("lets an early retiree reach an age below 40", () => {
      const props = {
        ...baseProps,
        scenario: { ...baseScenario, currentAge: 45, retirementAge: 35 },
      }
      render(<ScenarioBar {...props} />)
      fireEvent.click(screen.getByRole("button", { name: /Show sliders/ }))
      expect(retirementSlider().min).toBe("35")
    })

    it("shows an age never set as not set and reports it only once chosen", () => {
      const props = {
        ...baseProps,
        scenario: { ...baseScenario, retirementAge: null },
      }
      render(<ScenarioBar {...props} />)
      fireEvent.click(screen.getByRole("button", { name: /Show sliders/ }))
      expect(screen.getByText("Not set")).toBeInTheDocument()
      expect(retirementSlider()).toHaveAttribute("aria-valuetext", "Not set")
      expect(props.onScenarioChange).not.toHaveBeenCalled()

      fireEvent.change(retirementSlider(), { target: { value: "58" } })
      expect(props.onScenarioChange).toHaveBeenCalledWith({ retirementAge: 58 })
    })

    it("treats the user as retired when told so", () => {
      const props = {
        ...baseProps,
        retired: true,
        scenario: { ...baseScenario, currentAge: 46, retirementAge: 50 },
      }
      render(<ScenarioBar {...props} />)
      fireEvent.click(screen.getByRole("button", { name: /Show sliders/ }))
      expect(retirementSlider().min).toBe("40")
    })
  })

  describe("Expected Real Return slider", () => {
    it("is present in the slider grid when expanded", () => {
      render(<ScenarioBar {...baseProps} />)
      fireEvent.click(screen.getByRole("button", { name: /Show sliders/ }))
      expect(screen.getByText("Expected Real Return")).toBeInTheDocument()
    })

    it("defaults to the plan's blended real return when realReturn is null", () => {
      // planCashAlloc=1.0, planCashRate=0.015 → blended=1.5%, real=1.5%-2.5%=-1.0%
      render(<ScenarioBar {...baseProps} />)
      fireEvent.click(screen.getByRole("button", { name: /Show sliders/ }))
      const realReturnSlider = screen
        .getByText("Expected Real Return")
        .closest(".space-y-2")
        ?.querySelector('input[type="range"]') as HTMLInputElement
      // Default: planBlended(1.5%) - planInflation(2.5%) = -1.0% = -0.01
      expect(Number(realReturnSlider.value)).toBeCloseTo(-0.01, 5)
    })

    it("uses scenario.realReturn when set", () => {
      const props = {
        ...baseProps,
        scenario: { ...baseScenario, realReturn: 0.04 },
      }
      render(<ScenarioBar {...props} />)
      fireEvent.click(screen.getByRole("button", { name: /Show sliders/ }))
      const realReturnSlider = screen
        .getByText("Expected Real Return")
        .closest(".space-y-2")
        ?.querySelector('input[type="range"]') as HTMLInputElement
      expect(Number(realReturnSlider.value)).toBeCloseTo(0.04, 5)
    })

    it("emits realReturn patch when slider changes", () => {
      render(<ScenarioBar {...baseProps} />)
      fireEvent.click(screen.getByRole("button", { name: /Show sliders/ }))
      const realReturnSlider = screen
        .getByText("Expected Real Return")
        .closest(".space-y-2")
        ?.querySelector('input[type="range"]') as HTMLInputElement
      fireEvent.change(realReturnSlider, { target: { value: "0.03" } })
      expect(baseProps.onScenarioChange).toHaveBeenCalledWith({
        realReturn: 0.03,
      })
    })
  })

  describe("path-to-horizon", () => {
    const offTrack = {
      targetAge: 90,
      currentMonthlyContribution: 1000,
      requiredMonthlyContribution: 1800,
      currentReturnRate: 0.015,
      requiredReturnRate: 0.0432,
    }

    it("does NOT render the off-track banner (now a backend Plan Insight)", () => {
      render(<ScenarioBar {...baseProps} pathToHorizon={offTrack} />)
      // The "what it takes" guidance moved to the backend OFF_TRACK finding
      // (PlanFindingsCard) — it must not be re-rendered here.
      expect(screen.queryByText(/Won.t last to age/)).not.toBeInTheDocument()
      expect(screen.queryByText(/To last to age 90/)).not.toBeInTheDocument()
      expect(screen.queryByText(/SGD1,800/)).not.toBeInTheDocument()
    })

    it("keeps the off-track caveat out of the headline gauge value", () => {
      render(
        <ScenarioBar
          {...baseProps}
          view="PENSION"
          fiMetrics={
            { fiProgress: 80, retirementAgeFiProgress: 125.3 } as never
          }
          pathToHorizon={offTrack}
        />,
      )
      // Value stays clean; the 4%-rule explanation moved to the gauge tooltip.
      expect(screen.getByText("125.3%")).toBeInTheDocument()
      expect(
        screen.queryByText(/125\.3% — based on the 4% rule/),
      ).not.toBeInTheDocument()
    })

    it("labels the headline gauge 'Retirement-Age Progress'", () => {
      render(
        <ScenarioBar
          {...baseProps}
          view="PENSION"
          fiMetrics={
            { fiProgress: 80, retirementAgeFiProgress: 125.3 } as never
          }
          pathToHorizon={offTrack}
        />,
      )
      expect(screen.getByText("Retirement-Age Progress")).toBeInTheDocument()
    })
  })

  describe("headline metric", () => {
    it("features the plan's headline metric instead of Coast FI", () => {
      render(
        <ScenarioBar
          {...baseProps}
          view="FIRE"
          fiMetrics={{ fiProgress: 82.3, coastFiProgress: 102.5 } as never}
          headlineMetric="EARLY_RETIREMENT_PROGRESS"
        />,
      )
      expect(screen.getByText("82.3%")).toBeInTheDocument()
      expect(screen.queryByText("Coast FI Progress")).not.toBeInTheDocument()
    })
  })

  describe("Cash → Investments education line", () => {
    it("shows blended return at 0% shift (motivates moving cash to investments)", () => {
      render(<ScenarioBar {...baseProps} />)
      fireEvent.click(screen.getByRole("button", { name: /Show sliders/ }))
      // 0% shift: 100% cash at 1.5% → blended=1.5%, real=1.5%-2.5%=-1.0% (red)
      expect(screen.getByText(/Expected:/)).toBeInTheDocument()
      expect(screen.getByText(/-1\.0% real/)).toBeInTheDocument()
    })

    it("shows positive real return when cash is shifted to investments", () => {
      render(
        <ScenarioBar
          {...baseProps}
          scenario={{ ...baseScenario, cashToInvestPercent: 50 }}
        />,
      )
      fireEvent.click(screen.getByRole("button", { name: /Show sliders/ }))
      // 50% shift: 0.5*1.5% + 0.5*7% = 0.75% + 3.5% = 4.25% blended, real=1.75%
      expect(screen.getByText(/\+1\.8% real/)).toBeInTheDocument()
    })

    it("shows the amber highlight box for Cash → Investments", () => {
      render(<ScenarioBar {...baseProps} />)
      fireEvent.click(screen.getByRole("button", { name: /Show sliders/ }))
      expect(
        screen.getByText(/Try it: move cash to investments/i),
      ).toBeInTheDocument()
    })
  })
})
