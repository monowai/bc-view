import React from "react"
import { render, screen, fireEvent } from "@testing-library/react"
import type { FiMetrics as FiMetricsType } from "types/independence"
import FiMetrics from "../FiMetrics"

/** What svc-retire sends for 5,000 a month and 500,000 held. */
function mkFi(overrides: Partial<FiMetricsType> = {}): FiMetricsType {
  return {
    fiNumber: 1500000,
    fiProgress: 33.33,
    gapToFi: 1000000,
    netMonthlyExpenses: 5000,
    totalMonthlyIncome: 0,
    isCoastFire: false,
    isFinanciallyIndependent: false,
    ...overrides,
  }
}

// Mock the usePrivacyMode hook
jest.mock("@hooks/usePrivacyMode", () => ({
  usePrivacyMode: jest.fn(() => ({
    hideValues: false,
    toggleHideValues: jest.fn(),
  })),
}))

const { usePrivacyMode } = jest.requireMock("@hooks/usePrivacyMode")

describe("FiMetrics", () => {
  const defaultProps = {
    liquidAssets: 500000,
    currency: "NZD",
    backendFiMetrics: mkFi(),
  }

  beforeEach(() => {
    jest.clearAllMocks()
    usePrivacyMode.mockReturnValue({
      hideValues: false,
      toggleHideValues: jest.fn(),
    })
  })

  it("renders Retirement Strategies heading", () => {
    render(<FiMetrics {...defaultProps} />)
    expect(screen.getByText("Retirement Strategies")).toBeInTheDocument()
  })

  it("shows the FI Number", () => {
    const { container } = render(<FiMetrics {...defaultProps} />)
    expect(screen.getByText("FI Number (25×)")).toBeInTheDocument()
    // Check the value appears in the output
    expect(container.textContent).toContain("1,500,000")
  })

  it("shows FI Progress", () => {
    render(<FiMetrics {...defaultProps} />)
    expect(screen.getByText("Progress")).toBeInTheDocument()
    // The percentage is in a span, verify it's present
    const container = screen.getByText("Progress").closest(".flex")
    expect(container).toHaveTextContent("33.3%")
  })

  // Worked out here the gap would be 1,000,000 and the progress 33.3%.
  it("shows the service's progress and gap where ours would differ", () => {
    render(
      <FiMetrics
        {...defaultProps}
        backendFiMetrics={mkFi({ fiProgress: 40, gapToFi: 900000 })}
      />,
    )
    expect(screen.getByText("40.0%")).toBeInTheDocument()
    expect(screen.getByText("NZD900,000")).toBeInTheDocument()
  })

  it("takes the service's 0 for a figure", () => {
    render(
      <FiMetrics
        {...defaultProps}
        backendFiMetrics={mkFi({ fiProgress: 0 })}
      />,
    )
    expect(screen.getByText("0.0%")).toBeInTheDocument()
    expect(screen.queryByText("33.3%")).not.toBeInTheDocument()
  })

  it("needs no FI number when income pays for everything", () => {
    render(
      <FiMetrics
        {...defaultProps}
        backendFiMetrics={mkFi({
          fiNumber: 0,
          fiProgress: 100,
          gapToFi: -500000,
          isFinanciallyIndependent: true,
        })}
      />,
    )
    expect(screen.getByText("FI Surplus")).toBeInTheDocument()
    expect(screen.queryByText("NZD1,500,000")).not.toBeInTheDocument()
  })

  it("shows the saving and the rate svc-retire used", () => {
    // Worked out here, 4,000 of 10,000 would be 40%.
    render(
      <FiMetrics
        {...defaultProps}
        workingIncomeMonthly={10000}
        monthlyInvestment={4000}
        backendFiMetrics={mkFi({ savingsRate: 35 })}
      />,
    )
    const savingsRow = screen.getByText("Savings Rate").closest("div")
    expect(savingsRow).toHaveTextContent("35.0%NZD4,000/mo")
  })

  it("works out no figure svc-retire did not send", () => {
    render(
      <FiMetrics
        {...defaultProps}
        workingIncomeMonthly={10000}
        monthlyInvestment={4000}
        currentAge={35}
        retirementAge={65}
      />,
    )
    expect(screen.queryByText("Savings Rate")).not.toBeInTheDocument()
    expect(screen.queryByText("Years to FI")).not.toBeInTheDocument()
    expect(screen.queryByText("Coast FI Number")).not.toBeInTheDocument()
  })

  it("shows Years to FI when not yet financially independent", () => {
    render(
      <FiMetrics
        {...defaultProps}
        backendFiMetrics={mkFi({ yearsToFi: 11, realYearsToFi: 14 })}
      />,
    )
    const row = screen.getByText("Years to FI").closest("div")
    expect(row).toHaveTextContent("~14 years")
    expect(row).not.toHaveTextContent("11")
  })

  it("names one year as the other tiles do", () => {
    render(
      <FiMetrics
        {...defaultProps}
        currentAge={45}
        fiAchievementAge={46}
        backendFiMetrics={mkFi({ yearsToFi: 1, realYearsToFi: 1 })}
      />,
    )
    const row = screen.getByText("Years to FI").closest("div")
    expect(row).toHaveTextContent("(age 45 → 46)~1 year")
  })

  it("shows a dash for years that contradict the age the page names", () => {
    render(
      <FiMetrics
        {...defaultProps}
        currentAge={40}
        fiAchievementAge={60}
        backendFiMetrics={mkFi({ yearsToFi: 11, realYearsToFi: 14 })}
      />,
    )
    const row = screen.getByText("Years to FI").closest("div")
    expect(row).toHaveTextContent("Years to FI–")
  })

  it("shows FI achieved message when progress >= 100%", () => {
    render(
      <FiMetrics
        {...defaultProps}
        backendFiMetrics={mkFi({ isFinanciallyIndependent: true })}
      />,
    )
    expect(screen.getByText("Financially Independent!")).toBeInTheDocument()
  })

  it("shows progress percentage over 100% when over-funded", () => {
    render(
      <FiMetrics
        {...defaultProps}
        backendFiMetrics={mkFi({ fiProgress: 200 })}
      />,
    )
    // Progress should show actual percentage
    const progressContainer = screen.getByText("Progress").closest(".flex")
    expect(progressContainer).toHaveTextContent("200.0%")
  })

  it("displays formula breakdown for FI Number", () => {
    render(<FiMetrics {...defaultProps} />)
    // Compact form: "NZD5,000/mo × 12 × 25"
    const formulaText = screen.getByText(/\/mo × 12 × 25/)
    expect(formulaText).toHaveTextContent("5,000")
  })

  it("shows current assets on progress scale", () => {
    render(<FiMetrics {...defaultProps} />)
    // Find the progress bar footer which shows assets range
    const progressSection = screen.getByText("Progress").closest("div")
    expect(progressSection?.parentElement).toHaveTextContent("500,000")
  })

  it("displays currency code with amounts", () => {
    const { container } = render(<FiMetrics {...defaultProps} />)
    // Currency code should appear in the rendered output
    expect(container.textContent).toContain("NZD")
  })

  it("does not show Years to FI when already financially independent", () => {
    render(
      <FiMetrics
        {...defaultProps}
        backendFiMetrics={mkFi({
          yearsToFi: 11,
          isFinanciallyIndependent: true,
        })}
      />,
    )
    expect(screen.queryByText("Years to FI")).not.toBeInTheDocument()
  })

  it("handles zero monthly expenses gracefully", () => {
    const { container } = render(
      <FiMetrics
        {...defaultProps}
        backendFiMetrics={mkFi({ fiNumber: 0, netMonthlyExpenses: 0 })}
      />,
    )
    // FI Number = 0, should not crash and should show 0 values
    expect(container).toBeInTheDocument()
    expect(screen.getByText("FI Number (25×)")).toBeInTheDocument()
  })

  describe("Target FI Age", () => {
    const working = {
      ...defaultProps,
      currentAge: 40,
      workingIncomeMonthly: 10000,
      monthlyInvestment: 4000,
      realReturnRate: 0.02,
      backendFiMetrics: mkFi({ savingsRate: 35 }),
    }

    it("compares with the savings rate svc-retire used", () => {
      render(<FiMetrics {...working} />)
      fireEvent.click(screen.getByText("Target FI Age"))
      expect(
        screen.getByText("Your current rate:").parentElement,
      ).toHaveTextContent("35.0%")
    })

    it.each([
      ["saving", { monthlyInvestment: undefined }],
      ["return", { realReturnRate: undefined }],
    ])("is left out when the %s is not known", (_, unknown) => {
      render(<FiMetrics {...working} {...unknown} />)
      expect(screen.queryByText("Target FI Age")).not.toBeInTheDocument()
    })
  })

  it("shows no stray 0 for a plan without pay", () => {
    const { container } = render(
      <FiMetrics {...defaultProps} currentAge={40} workingIncomeMonthly={0} />,
    )
    expect(container.textContent).toMatch(/Gap to FINZD1,000,000$/)
  })

  describe("Coast FIRE", () => {
    const CURRENT_AGE = 35
    const RETIREMENT_AGE = 65 // yearsToRetirement = 30

    const coastProps = {
      ...defaultProps,
      currentAge: CURRENT_AGE,
      retirementAge: RETIREMENT_AGE,
      backendFiMetrics: mkFi({ coastFiNumber: 197000, coastFiProgress: 50 }),
    }

    it("shows the Coast FI Number", () => {
      const { container } = render(<FiMetrics {...coastProps} />)
      expect(screen.getByText("Coast FI Number")).toBeInTheDocument()
      expect(container.textContent).toContain("Coast FI Progress")
    })

    it("shows Coast FIRE achieved when assets exceed Coast FI Number", () => {
      render(
        <FiMetrics
          {...coastProps}
          liquidAssets={250000}
          backendFiMetrics={mkFi({
            coastFiNumber: 197000,
            coastFiProgress: 127, // 250k/197k = ~127%
            isCoastFire: true,
          })}
        />,
      )
      expect(screen.getByText("Coast FIRE Achieved!")).toBeInTheDocument()
    })

    it("does not show Coast FIRE when already fully FI", () => {
      render(
        <FiMetrics
          {...coastProps}
          liquidAssets={2000000} // Above full FI Number of 1,500,000
          backendFiMetrics={mkFi({
            coastFiNumber: 197000,
            coastFiProgress: 50,
            fiProgress: 133,
            isFinanciallyIndependent: true,
          })}
        />,
      )
      expect(screen.getByText("Financially Independent!")).toBeInTheDocument()
      expect(screen.queryByText("Coast FI Number")).not.toBeInTheDocument()
    })

    it("does not show Coast FIRE when retirementAge not provided", () => {
      render(<FiMetrics {...coastProps} retirementAge={undefined} />)
      expect(screen.queryByText("Coast FI Number")).not.toBeInTheDocument()
    })

    it("shows years to retirement in Coast FI section", () => {
      const age = 40
      const retireAt = 60
      const yearsToRetire = retireAt - age // 20
      render(
        <FiMetrics
          {...defaultProps}
          currentAge={age}
          retirementAge={retireAt}
          backendFiMetrics={mkFi({
            coastFiNumber: 400000,
            coastFiProgress: 25,
          })}
        />,
      )
      expect(
        screen.getByText(
          new RegExp(`${yearsToRetire}yr to retirement, age ${retireAt}`),
        ),
      ).toBeInTheDocument()
    })
  })

  describe("Privacy Mode", () => {
    it("hides FI Number when privacy mode is enabled", () => {
      usePrivacyMode.mockReturnValue({
        hideValues: true,
        toggleHideValues: jest.fn(),
      })
      const { container } = render(<FiMetrics {...defaultProps} />)
      // Should not show actual values
      expect(container.textContent).not.toContain("1,500,000")
      // Should show hidden placeholder
      expect(container.textContent).toContain("****")
    })

    it("hides FI Progress percentage when privacy mode is enabled", () => {
      usePrivacyMode.mockReturnValue({
        hideValues: true,
        toggleHideValues: jest.fn(),
      })
      render(<FiMetrics {...defaultProps} />)
      const progressContainer = screen.getByText("Progress").closest(".flex")
      expect(progressContainer).toHaveTextContent("****")
      expect(progressContainer).not.toHaveTextContent("33.3%")
    })

    it("hides savings rate when privacy mode is enabled", () => {
      usePrivacyMode.mockReturnValue({
        hideValues: true,
        toggleHideValues: jest.fn(),
      })
      render(
        <FiMetrics
          {...defaultProps}
          monthlyInvestment={4000}
          backendFiMetrics={mkFi({ savingsRate: 40 })}
        />,
      )
      const savingsRow = screen.getByText("Savings Rate").closest("div")
      expect(savingsRow).toHaveTextContent("****")
      expect(savingsRow).not.toHaveTextContent("40.0%")
    })

    it("hides Years to FI when privacy mode is enabled", () => {
      usePrivacyMode.mockReturnValue({
        hideValues: true,
        toggleHideValues: jest.fn(),
      })
      render(
        <FiMetrics
          {...defaultProps}
          backendFiMetrics={mkFi({ yearsToFi: 11 })}
        />,
      )
      const yearsRow = screen.getByText("Years to FI").closest("div")
      expect(yearsRow).toHaveTextContent("****")
    })

    it("hides Coast FI Number when privacy mode is enabled", () => {
      usePrivacyMode.mockReturnValue({
        hideValues: true,
        toggleHideValues: jest.fn(),
      })
      const { container } = render(
        <FiMetrics
          {...defaultProps}
          currentAge={35}
          retirementAge={65}
          backendFiMetrics={mkFi({
            coastFiNumber: 197000,
            coastFiProgress: 50,
          })}
        />,
      )
      // Should show the label but not the value
      expect(screen.getByText("Coast FI Number")).toBeInTheDocument()
      expect(container.textContent).toContain("****")
    })

    it("does not show FI Achieved message when privacy mode is enabled", () => {
      usePrivacyMode.mockReturnValue({
        hideValues: true,
        toggleHideValues: jest.fn(),
      })
      render(
        <FiMetrics
          {...defaultProps}
          backendFiMetrics={mkFi({ isFinanciallyIndependent: true })}
        />,
      )
      expect(
        screen.queryByText("Financially Independent!"),
      ).not.toBeInTheDocument()
    })

    it("does not show Coast FIRE Achieved message when privacy mode is enabled", () => {
      usePrivacyMode.mockReturnValue({
        hideValues: true,
        toggleHideValues: jest.fn(),
      })
      render(
        <FiMetrics
          {...defaultProps}
          liquidAssets={250000}
          currentAge={35}
          retirementAge={65}
          backendFiMetrics={mkFi({
            coastFiNumber: 197000,
            coastFiProgress: 127,
            isCoastFire: true,
          })}
        />,
      )
      expect(screen.queryByText("Coast FIRE Achieved!")).not.toBeInTheDocument()
    })
  })

  it("applies correct progress color based on FI percentage", () => {
    // Under 50% - orange
    const { rerender } = render(<FiMetrics {...defaultProps} />)
    let progressSpan = screen
      .getByText("Progress")
      .closest(".flex")
      ?.querySelector(".font-semibold")
    expect(progressSpan).toHaveClass("text-orange-700")

    // 50-75% - yellow
    rerender(
      <FiMetrics
        {...defaultProps}
        backendFiMetrics={mkFi({ fiProgress: 60 })}
      />,
    )
    progressSpan = screen
      .getByText("Progress")
      .closest(".flex")
      ?.querySelector(".font-semibold")
    expect(progressSpan).toHaveClass("text-yellow-600")

    // 75-100% - blue
    rerender(
      <FiMetrics
        {...defaultProps}
        backendFiMetrics={mkFi({ fiProgress: 80 })}
      />,
    )
    progressSpan = screen
      .getByText("Progress")
      .closest(".flex")
      ?.querySelector(".font-semibold")
    expect(progressSpan).toHaveClass("text-blue-600")

    // 100%+ - green
    rerender(
      <FiMetrics
        {...defaultProps}
        backendFiMetrics={mkFi({ fiProgress: 107 })}
      />,
    )
    progressSpan = screen
      .getByText("Progress")
      .closest(".flex")
      ?.querySelector(".font-semibold")
    expect(progressSpan).toHaveClass("text-green-700")
  })

  describe("Retirement Strategies", () => {
    const rubyPensionProps = {
      ...defaultProps,
      backendFiMetrics: mkFi({
        retirementAgeFiProgress: 54.0,
        bridgeYears: 3.33,
        bridgeYearsNeeded: 13,
        bridgeProgress: 25.64,
        incomeCoverageAtRetirement: 44.44,
      }),
    }

    it("always renders the FIRE Strategy section", () => {
      render(<FiMetrics {...defaultProps} />)
      expect(screen.getByText("FIRE Strategy")).toBeInTheDocument()
    })

    it("renders Pension + Bridge sections for a pension saver", () => {
      render(<FiMetrics {...rubyPensionProps} />)
      expect(screen.getByText("Pension Strategy")).toBeInTheDocument()
      expect(screen.getByText("Self-funded Years")).toBeInTheDocument()
      expect(screen.getByText("Retirement-Age Progress")).toBeInTheDocument()
      expect(screen.getByText("Income Coverage")).toBeInTheDocument()
      expect(screen.getByText("Self-funded years")).toBeInTheDocument()
    })

    it("hides Pension + Bridge when no guaranteed income configured", () => {
      render(<FiMetrics {...defaultProps} />)
      expect(screen.queryByText("Pension Strategy")).not.toBeInTheDocument()
      expect(screen.queryByText("Self-funded Years")).not.toBeInTheDocument()
    })

    it("shows Pension but not Bridge when no years-to-retirement gap", () => {
      // Income coverage present but no bridge data → user is at/past retirement age
      render(
        <FiMetrics
          {...defaultProps}
          backendFiMetrics={mkFi({ incomeCoverageAtRetirement: 70 })}
        />,
      )
      expect(screen.getByText("Pension Strategy")).toBeInTheDocument()
      expect(screen.getByText("Income Coverage")).toBeInTheDocument()
      expect(screen.queryByText("Self-funded Years")).not.toBeInTheDocument()
    })

    it("formats Retirement-Age Progress as a percentage", () => {
      render(<FiMetrics {...rubyPensionProps} />)
      const row = screen
        .getByText("Retirement-Age Progress")
        .closest("div")?.parentElement
      expect(row?.textContent).toContain("54.0%")
    })

    it("formats Self-funded years as years out of needed", () => {
      render(<FiMetrics {...rubyPensionProps} />)
      const row = screen
        .getByText("Self-funded years")
        .closest("div")?.parentElement
      expect(row?.textContent).toContain("3.3 / 13 years")
    })

    it("formats Income Coverage as a percentage", () => {
      render(<FiMetrics {...rubyPensionProps} />)
      const row = screen
        .getByText("Income Coverage")
        .closest("div")?.parentElement
      expect(row?.textContent).toContain("44.4%")
    })

    it("respects privacy mode by hiding values", () => {
      usePrivacyMode.mockReturnValue({
        hideValues: true,
        toggleHideValues: jest.fn(),
      })
      render(<FiMetrics {...rubyPensionProps} />)
      const row = screen
        .getByText("Retirement-Age Progress")
        .closest("div")?.parentElement
      expect(row?.textContent).not.toContain("54.0%")
    })

    it("colours Income Coverage green when fully covered", () => {
      render(
        <FiMetrics
          {...defaultProps}
          backendFiMetrics={mkFi({ incomeCoverageAtRetirement: 100 })}
        />,
      )
      const span = screen
        .getByText("Income Coverage")
        .closest("div")
        ?.parentElement?.querySelector(".font-semibold")
      expect(span).toHaveClass("text-green-700")
    })

    it("orders Pension gauges by value descending so best news leads", () => {
      // Ruby: Retirement-Age Progress 54 > Income Coverage 44.44
      render(<FiMetrics {...rubyPensionProps} />)
      const pensionHeader = screen.getByText("Pension Strategy")
      const section = pensionHeader.closest(".pt-4")
      const labels = Array.from(
        section?.querySelectorAll("span.text-gray-600") ?? [],
      ).map((el) => el.textContent)
      expect(labels).toEqual(["Retirement-Age Progress", "Income Coverage"])
    })

    it("shows green funded banner when bridge is covered (bridgeProgress >= 100)", () => {
      render(
        <FiMetrics
          {...defaultProps}
          backendFiMetrics={mkFi({
            retirementAgeFiProgress: 106.6,
            bridgeProgress: 120,
            bridgeYearsNeeded: 13,
          })}
        />,
      )
      expect(
        screen.getByText("Funded — liquid covers the gap to your pension"),
      ).toBeInTheDocument()
    })

    it("shows amber banner when lifetime funded but bridge is partial (60-99%)", () => {
      render(
        <FiMetrics
          {...defaultProps}
          backendFiMetrics={mkFi({
            retirementAgeFiProgress: 106.6,
            bridgeProgress: 70,
            bridgeYearsNeeded: 13,
          })}
        />,
      )
      expect(
        screen.getByText(
          "Lifetime funded — but liquid may run short before pension",
        ),
      ).toBeInTheDocument()
    })

    it("shows orange banner when bridge gap is significant (<60%)", () => {
      render(
        <FiMetrics
          {...defaultProps}
          backendFiMetrics={mkFi({
            retirementAgeFiProgress: 106.6,
            bridgeProgress: 40,
            bridgeYearsNeeded: 13,
          })}
        />,
      )
      expect(
        screen.getByText(
          "Lifetime funded — bridge gap to pension is significant",
        ),
      ).toBeInTheDocument()
    })

    it("treats missing bridgeProgress as no-bridge-needed (green banner)", () => {
      render(
        <FiMetrics
          {...defaultProps}
          backendFiMetrics={mkFi({
            retirementAgeFiProgress: 106.6,
            // bridgeProgress omitted — user already past pension start
          })}
        />,
      )
      expect(
        screen.getByText("Funded — liquid covers the gap to your pension"),
      ).toBeInTheDocument()
    })

    it("shows no funded banner when lifetime FI is not yet achieved", () => {
      render(
        <FiMetrics
          {...defaultProps}
          backendFiMetrics={mkFi({
            retirementAgeFiProgress: 85,
            bridgeProgress: 120,
          })}
        />,
      )
      expect(screen.queryByText(/Funded — /)).not.toBeInTheDocument()
      expect(screen.queryByText(/Lifetime funded/)).not.toBeInTheDocument()
    })

    it("shows Active badge on FIRE Strategy when effective strategy is FIRE", () => {
      render(<FiMetrics {...defaultProps} effectiveStrategy="FIRE" />)
      const header = screen.getByText("FIRE Strategy")
      const row = header.closest(".justify-between")
      expect(row?.textContent).toContain("Active")
    })

    it("shows Active badge on Pension Strategy when effective strategy is PENSION", () => {
      render(<FiMetrics {...rubyPensionProps} effectiveStrategy="PENSION" />)
      const header = screen.getByText("Pension Strategy")
      const row = header.closest(".justify-between")
      expect(row?.textContent).toContain("Active")
    })

    it("shows Active badge on Self-funded Years when effective strategy is HYBRID", () => {
      render(<FiMetrics {...rubyPensionProps} effectiveStrategy="HYBRID" />)
      const header = screen.getByText("Self-funded Years")
      const row = header.closest(".justify-between")
      expect(row?.textContent).toContain("Active")
    })

    it("does not show Active badge when effectiveStrategy is undefined", () => {
      const { container } = render(<FiMetrics {...rubyPensionProps} />)
      expect(container.textContent).not.toContain("Active")
    })

    it("view=ALL shows every section regardless of eligibility", () => {
      render(<FiMetrics {...rubyPensionProps} view="ALL" />)
      expect(screen.getByText("FIRE Strategy")).toBeInTheDocument()
      expect(screen.getByText("Pension Strategy")).toBeInTheDocument()
      expect(screen.getByText("Self-funded Years")).toBeInTheDocument()
    })

    it("view=FIRE hides Pension + Bridge for Ruby", () => {
      render(<FiMetrics {...rubyPensionProps} view="FIRE" />)
      expect(screen.getByText("FIRE Strategy")).toBeInTheDocument()
      expect(screen.queryByText("Pension Strategy")).not.toBeInTheDocument()
      expect(screen.queryByText("Self-funded Years")).not.toBeInTheDocument()
    })

    it("view=PENSION hides FIRE + Bridge for Ruby", () => {
      render(<FiMetrics {...rubyPensionProps} view="PENSION" />)
      expect(screen.queryByText("FIRE Strategy")).not.toBeInTheDocument()
      expect(screen.getByText("Pension Strategy")).toBeInTheDocument()
      expect(screen.queryByText("Self-funded Years")).not.toBeInTheDocument()
    })

    it("view=HYBRID hides FIRE + Pension for Ruby", () => {
      render(<FiMetrics {...rubyPensionProps} view="HYBRID" />)
      expect(screen.queryByText("FIRE Strategy")).not.toBeInTheDocument()
      expect(screen.queryByText("Pension Strategy")).not.toBeInTheDocument()
      expect(screen.getByText("Self-funded Years")).toBeInTheDocument()
    })

    it("view defaults to ALL when omitted (plain FIRE user shows FIRE only)", () => {
      render(<FiMetrics {...defaultProps} />)
      expect(screen.getByText("FIRE Strategy")).toBeInTheDocument()
      // No backend pension/bridge data → those sections still hidden.
      expect(screen.queryByText("Pension Strategy")).not.toBeInTheDocument()
      expect(screen.queryByText("Self-funded Years")).not.toBeInTheDocument()
    })

    it("hides funded banner when classic FI already achieved", () => {
      render(
        <FiMetrics
          {...defaultProps}
          liquidAssets={2_000_000}
          backendFiMetrics={mkFi({
            fiProgress: 133,
            isFinanciallyIndependent: true,
            retirementAgeFiProgress: 150,
          })}
        />,
      )
      // Classic banner wins; pension banner stays hidden to avoid duplication
      expect(screen.getByText("Financially Independent!")).toBeInTheDocument()
      expect(screen.queryByText(/Funded — /)).not.toBeInTheDocument()
      expect(screen.queryByText(/Lifetime funded/)).not.toBeInTheDocument()
    })
  })

  describe("Path to Horizon (off-track)", () => {
    // Off-track plan: green Retirement-Age Progress 125% would otherwise mislead.
    const offTrackProps = {
      ...defaultProps,
      backendFiMetrics: mkFi({ retirementAgeFiProgress: 125 }),
      pathToHorizon: {
        targetAge: 90,
        currentMonthlyContribution: 1000,
        requiredMonthlyContribution: 1800,
        currentReturnRate: 0.015,
        requiredReturnRate: 0.0432,
      },
    }

    it("does NOT render the off-track header (now a backend Plan Insight)", () => {
      render(<FiMetrics {...offTrackProps} />)
      // The "what it takes" guidance moved to the backend OFF_TRACK finding
      // (PlanFindingsCard) — it must not be re-rendered here.
      expect(screen.queryByText(/Won.t last to age/)).not.toBeInTheDocument()
      expect(screen.queryByText(/To last to age 90/)).not.toBeInTheDocument()
      expect(screen.queryByText(/NZD1,800/)).not.toBeInTheDocument()
    })

    it("does NOT render the contribution-gap detail", () => {
      render(<FiMetrics {...offTrackProps} />)
      // gap = 1800 - 1000 = 800; this body detail moved to the backend finding.
      expect(screen.queryByText(/Add ~NZD800\/mo/)).not.toBeInTheDocument()
    })

    it("keeps the off-track caveat OUT of the Retirement-Age gauge value", () => {
      render(<FiMetrics {...offTrackProps} />)
      // The value stays clean ("125.0%"); the 4%-rule explanation now lives in
      // the gauge tooltip so a green % can't read as success on its own.
      // Appears twice — the stacked headline "incl. income" label and the
      // Retirement-Age gauge — both clean.
      expect(screen.getAllByText("125.0%").length).toBeGreaterThan(0)
      expect(
        screen.queryByText(/125\.0% — based on the 4% rule/),
      ).not.toBeInTheDocument()
    })

    it("moves the off-track 4%-rule explanation into the gauge tooltip", () => {
      render(<FiMetrics {...offTrackProps} />)
      fireEvent.mouseEnter(screen.getByText("Retirement-Age Progress"))
      expect(
        screen.getByText(
          /uses the 4% rule, which this plan's returns don't meet/,
        ),
      ).toBeInTheDocument()
    })

    it("suppresses the green funded banner when off-track", () => {
      render(<FiMetrics {...offTrackProps} />)
      // retirementAgeFiProgress 125% would normally fire the green banner
      expect(screen.queryByText(/Funded — /)).not.toBeInTheDocument()
      expect(screen.queryByText(/Lifetime funded/)).not.toBeInTheDocument()
    })

    it("keeps the existing funded banner when on-track (no pathToHorizon)", () => {
      render(
        <FiMetrics
          {...defaultProps}
          backendFiMetrics={mkFi({
            retirementAgeFiProgress: 106.6,
            bridgeProgress: 120,
            bridgeYearsNeeded: 13,
          })}
        />,
      )
      expect(
        screen.getByText("Funded — liquid covers the gap to your pension"),
      ).toBeInTheDocument()
    })
  })

  describe("Stacked FI progress (portfolio + guaranteed income)", () => {
    it("renders the guaranteed-income segment and the combined 'incl. income' total", () => {
      // NZD Live In: portfolio 82.45%, with Social Security 105.63%.
      render(
        <FiMetrics
          {...defaultProps}
          backendFiMetrics={mkFi({
            fiProgress: 82.45,
            retirementAgeFiProgress: 105.63,
          })}
        />,
      )
      expect(screen.getByText("+ Social Security")).toBeInTheDocument()
      expect(screen.getByText("incl. income")).toBeInTheDocument()
      // Combined total shown with overflow (unclamped) — one decimal. Appears in
      // both the headline label and the Retirement-Age gauge below.
      expect(screen.getAllByText("105.6%").length).toBeGreaterThan(0)
    })

    it("omits the income segment when there is no guaranteed income", () => {
      render(
        <FiMetrics
          {...defaultProps}
          backendFiMetrics={mkFi({ fiProgress: 60 })}
        />,
      )
      expect(screen.queryByText("+ Social Security")).not.toBeInTheDocument()
      expect(screen.queryByText("incl. income")).not.toBeInTheDocument()
    })
  })
})
