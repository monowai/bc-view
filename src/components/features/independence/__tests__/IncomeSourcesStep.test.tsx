import React from "react"
import { render, screen, fireEvent, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import { useForm, FormProvider } from "react-hook-form"
import { yupResolver } from "@hookform/resolvers/yup"
import { SWRConfig } from "swr"
import { makeJourney } from "@test-fixtures/independence"
import { currentAgeFromSettings } from "@lib/independence/age"
import IncomeSourcesStep from "../steps/IncomeSourcesStep"
import {
  incomeSourcesSchema,
  defaultWizardValues,
} from "@lib/independence/schema"
import { IndependencePlan, WizardFormData } from "types/independence"

// Mock usePrivateAssetConfigs to avoid SWR async updates
const mockUsePrivateAssetConfigs = jest.fn()
jest.mock("@utils/assets/usePrivateAssetConfigs", () => ({
  usePrivateAssetConfigs: () => mockUsePrivateAssetConfigs(),
}))

const mockSettings = { yearOfBirth: 1980, targetIndependenceAge: 60 }
jest.mock("@components/features/independence/useIndependenceSettings", () => ({
  useIndependenceSettings: () => ({ settings: mockSettings }),
}))

const mockProjectLumpSum = jest.fn()
jest.mock("@utils/api/client/independence", () => ({
  ...jest.requireActual("@utils/api/client/independence"),
  projectLumpSum: (request: unknown) => mockProjectLumpSum(request),
}))

const TestWrapper: React.FC<{
  children?: React.ReactNode
  journey?: IndependencePlan
}> = ({ journey }) => {
  const methods = useForm<WizardFormData>({
    resolver: yupResolver(incomeSourcesSchema) as any,
    defaultValues: defaultWizardValues,
    mode: "onBlur",
  })

  return (
    <FormProvider {...methods}>
      <form>
        <IncomeSourcesStep
          control={methods.control}
          errors={methods.formState.errors}
          journey={journey}
        />
      </form>
    </FormProvider>
  )
}

describe("IncomeSourcesStep", () => {
  beforeEach(() => {
    // Default: no pension assets configured
    mockUsePrivateAssetConfigs.mockReturnValue({
      configs: [],
      assetNames: {},
      isLoading: false,
      error: undefined,
      getNetRentalByCurrency: () => ({}),
    })
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  it("renders all income fields", () => {
    render(
      <TestWrapper>
        <div />
      </TestWrapper>,
    )

    expect(screen.getByLabelText(/pension/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/government benefits/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/other income/i)).toBeInTheDocument()
  })

  it("shows empty value for zero income fields", () => {
    render(
      <TestWrapper>
        <div />
      </TestWrapper>,
    )

    // MathInput shows empty string for zero values (better UX)
    expect(screen.getByLabelText(/pension/i)).toHaveValue("")
    expect(screen.getByLabelText(/government benefits/i)).toHaveValue("")
    expect(screen.getByLabelText(/other income/i)).toHaveValue("")
  })

  it("displays total monthly income", () => {
    render(
      <TestWrapper>
        <div />
      </TestWrapper>,
    )

    expect(screen.getByText(/total monthly income/i)).toBeInTheDocument()
    expect(screen.getByText("$0")).toBeInTheDocument()
  })

  it("updates total when income values change", async () => {
    render(
      <TestWrapper>
        <div />
      </TestWrapper>,
    )

    const pensionInput = screen.getByLabelText(/pension/i)
    fireEvent.change(pensionInput, { target: { value: "1000" } })

    await waitFor(() => {
      expect(screen.getByText("$1,000")).toBeInTheDocument()
    })
  })

  it("shows description for each income type", () => {
    render(
      <TestWrapper>
        <div />
      </TestWrapper>,
    )

    expect(
      screen.getByText(/expected pension from employer/i),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/expected government benefits/i),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/part-time work, annuities, or other sources/i),
    ).toBeInTheDocument()
  })

  describe("pension input visibility", () => {
    it("shows manual pension input when no pension assets are configured", () => {
      mockUsePrivateAssetConfigs.mockReturnValue({
        configs: [],
        isLoading: false,
        error: undefined,
        getNetRentalByCurrency: () => ({}),
      })

      render(
        <TestWrapper>
          <div />
        </TestWrapper>,
      )

      expect(screen.getByLabelText(/pension/i)).toBeInTheDocument()
      expect(
        screen.getByText(/expected pension from employer/i),
      ).toBeInTheDocument()
    })

    it("hides pension input and shows info box when pension assets are configured", () => {
      mockUsePrivateAssetConfigs.mockReturnValue({
        configs: [
          {
            id: "pension-1",
            assetId: "pension-1",
            isPension: true,
            isPrimaryResidence: false,
            monthlyRentalIncome: 0,
            managementFeePercent: 0,
            monthlyManagementFee: 0,
          },
        ],
        isLoading: false,
        error: undefined,
        getNetRentalByCurrency: () => ({}),
      })

      render(
        <TestWrapper>
          <div />
        </TestWrapper>,
      )

      // Pension input should not be rendered
      expect(screen.queryByLabelText(/pension/i)).not.toBeInTheDocument()

      // Info box should be shown with header. Body now lists each pension
      // asset rather than a 'configured from N assets' summary string, so
      // assert the new header copy + that the asset id surfaces in a row.
      expect(
        screen.getByRole("heading", {
          name: /income from private retirement plans/i,
        }),
      ).toBeInTheDocument()
      expect(screen.getByText(/pension-1/)).toBeInTheDocument()
    })

    it("shows correct pluralization for multiple pension assets", () => {
      mockUsePrivateAssetConfigs.mockReturnValue({
        configs: [
          {
            id: "pension-1",
            assetId: "pension-1",
            isPension: true,
            isPrimaryResidence: false,
            monthlyRentalIncome: 0,
            managementFeePercent: 0,
            monthlyManagementFee: 0,
          },
          {
            id: "pension-2",
            assetId: "pension-2",
            isPension: true,
            isPrimaryResidence: false,
            monthlyRentalIncome: 0,
            managementFeePercent: 0,
            monthlyManagementFee: 0,
          },
        ],
        isLoading: false,
        error: undefined,
        getNetRentalByCurrency: () => ({}),
      })

      render(
        <TestWrapper>
          <div />
        </TestWrapper>,
      )

      // List renders one row per pension asset; assert both ids show up.
      expect(screen.getByText(/pension-1/)).toBeInTheDocument()
      expect(screen.getByText(/pension-2/)).toBeInTheDocument()
    })
  })

  describe("a pension that pays out once", () => {
    const lumpSum = {
      assetId: "pension-1",
      isPension: true,
      lumpSum: true,
      payoutAge: 70,
      monthlyContribution: 1200,
      contributionFrequency: "ANNUAL",
      expectedReturnRate: 0.05,
    }

    const renderPension = (config = {}, journey?: IndependencePlan): void => {
      mockUsePrivateAssetConfigs.mockReturnValue({
        configs: [{ ...lumpSum, ...config }],
      })
      render(
        <SWRConfig value={{ provider: () => new Map() }}>
          <TestWrapper journey={journey} />
        </SWRConfig>,
      )
    }

    beforeEach(() =>
      mockProjectLumpSum.mockResolvedValue({ projectedPayout: 98765.4 }),
    )

    it("shows what the service works out with the stage's own assumptions", async () => {
      renderPension()
      expect(
        await screen.findByText("~$98,765 lump sum from contributions"),
      ).toBeInTheDocument()
      expect(mockProjectLumpSum).toHaveBeenCalledWith({
        monthlyContribution: 100,
        expectedReturnRate: 0.05,
        currentAge: currentAgeFromSettings(mockSettings),
        payoutAge: 70,
        inflationRate: 0.025,
        retirementAge: 60,
      })
    })

    it("uses the journey's inflation while the stage inherits it", async () => {
      renderPension({}, makeJourney({ inflationRate: 0.04 }))
      await waitFor(() =>
        expect(mockProjectLumpSum).toHaveBeenCalledWith(
          expect.objectContaining({ inflationRate: 0.04 }),
        ),
      )
    })

    it("says why when the payout can't be worked out", async () => {
      mockProjectLumpSum.mockRejectedValue(new Error("offline"))
      renderPension()
      expect(
        await screen.findByText("Lump sum not known: offline"),
      ).toBeInTheDocument()
    })

    it("asks for nothing without a payout age, and says so", () => {
      renderPension({ payoutAge: undefined })
      expect(
        screen.getByText("Lump sum (set age to project)"),
      ).toBeInTheDocument()
      expect(mockProjectLumpSum).not.toHaveBeenCalled()
    })

    it("shows no amount for a policy that takes no premium", () => {
      renderPension({ monthlyContribution: 0 })
      expect(screen.getByText("Lump sum")).toBeInTheDocument()
      expect(mockProjectLumpSum).not.toHaveBeenCalled()
    })
  })
})
