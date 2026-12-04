import React from "react"
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react"
import "@testing-library/jest-dom"
import PayslipModal from "../PayslipModal"
import { SGD, makePayslip, makePortfolio } from "@test-fixtures/beancounter"
import {
  makePayslipTemplate,
  makeWorkScenario,
} from "@test-fixtures/independence"
import { formatDate, todayIso } from "@lib/formatters"
import { workScenariosKey } from "@utils/api/client/independence"
import type { WorkScenario } from "types/independence"

// Two portfolios by default → "master" mode where the Portfolio selector is
// shown. Zen mode (a single portfolio, selector hidden) is exercised below by
// overriding this to one entry.
const masterPortfolios = {
  data: [
    makePortfolio({ id: "pf-1", code: "MAIN", name: "Main", base: SGD }),
    makePortfolio({ id: "pf-2", code: "SECOND", name: "Second", base: SGD }),
  ],
}
const zenPortfolios = {
  data: [makePortfolio({ id: "pf-1", code: "MAIN", name: "Main", base: SGD })],
}
let mockPortfolios: typeof masterPortfolios = masterPortfolios
const mockCash = {
  data: [
    {
      id: "cash-sgd",
      code: "SGD",
      name: "SGD Cash",
      assetCategory: { id: "CASH", name: "Cash" },
      market: { code: "CASH" },
    },
  ],
}
const mockTradeAccounts = {
  data: [
    {
      id: "wise-usd",
      code: "WISE",
      name: "Wise USD",
      priceSymbol: "USD",
      market: { code: "US", currency: { code: "USD" } },
    },
  ],
}
const mockBankAccounts = {
  data: [
    {
      id: "dbs-sgd",
      code: "DBS",
      name: "DBS Savings",
      priceSymbol: "SGD",
      market: { code: "SG", currency: { code: "SGD" } },
    },
  ],
}

let mockPlans: { data: Array<{ workingIncomeMonthly?: number }> } = { data: [] }
let mockScenarios: { data: Array<Partial<WorkScenario>> } = { data: [] }
const mockMutate = jest.fn()
let mockRecurring: { data: Record<string, unknown> | null } = { data: null }

// Synchronous SWR: route by key substring.
jest.mock("swr", () => ({
  __esModule: true,
  default: (key: string | null) => {
    if (!key) return { data: undefined, error: undefined, isLoading: false }
    // CPF "where held" lookup → the CPF asset lives in pf-1.
    if (key.includes("payslips/recurring"))
      return { data: mockRecurring, error: undefined, isLoading: false }
    if (key.includes("/positions"))
      return { data: "pf-1", error: undefined, isLoading: false }
    if (key.includes("work-scenarios"))
      return { data: mockScenarios, error: undefined, isLoading: false }
    if (key.includes("independence/plans"))
      return { data: mockPlans, error: undefined, isLoading: false }
    if (key.includes("portfolios"))
      return { data: mockPortfolios, error: undefined, isLoading: false }
    if (key.includes("category=TRADE"))
      return { data: mockTradeAccounts, error: undefined, isLoading: false }
    if (key.includes("category=ACCOUNT"))
      return { data: mockBankAccounts, error: undefined, isLoading: false }
    if (key.includes("cash"))
      return { data: mockCash, error: undefined, isLoading: false }
    return { data: { data: [] }, error: undefined, isLoading: false }
  },
  mutate: (...args: unknown[]) => mockMutate(...args),
}))

const mockPreferences = {
  preferences: {
    id: "u1",
    yearOfBirth: 1985,
    reportingCurrencyCode: "USD",
    defaultPayslipPortfolioId: "pf-1",
    defaultPayslipCashAssetId: "cash-sgd",
  } as Record<string, unknown>,
  isLoading: false,
  refetch: jest.fn(),
}
jest.mock("@contexts/UserPreferencesContext", () => ({
  useUserPreferences: () => mockPreferences,
}))

let mockConfigs: Array<{ assetId: string; policyType: string }> = []
jest.mock("@lib/assets/usePrivateAssetConfigs", () => ({
  usePrivateAssetConfigs: () => ({ configs: mockConfigs }),
}))

let mockDc:
  | {
      employeeContribution: number
      employerContribution: number
      employeeRate: number
      cappedSalary: number
      hasDefinedContribution: boolean
      buckets?: { code: string; amount: number }[]
    }
  | undefined
const mockPreview = jest.fn()
jest.mock("@components/features/independence/useDefinedContribution", () => ({
  usePayslipCpfPreview: (...args: unknown[]) => {
    mockPreview(...args)
    return { data: mockDc }
  },
}))

describe("PayslipModal", () => {
  beforeEach(() => {
    mockPortfolios = masterPortfolios
    mockConfigs = []
    mockDc = undefined
    mockPlans = { data: [] }
    mockScenarios = { data: [] }
    mockRecurring = { data: null }
    mockMutate.mockClear()
    mockPreview.mockClear()
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    }) as unknown as typeof fetch
  })

  it("renders the core fields", () => {
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    expect(screen.getByText("Enter Payslip")).toBeInTheDocument()
    expect(screen.getByLabelText("Gross salary")).toBeInTheDocument()
    expect(screen.getByLabelText("Portfolio")).toBeInTheDocument()
    expect(screen.getByLabelText("Pay into")).toBeInTheDocument()
    expect(screen.getByLabelText("Tax deducted")).toBeInTheDocument()
  })

  it("defaults Gross salary to the active work scenario's monthly income", () => {
    // Scenario income wins over the plan field (the authoritative source).
    mockScenarios = {
      data: [
        { isCurrent: false, workingIncomeMonthly: 1000 },
        { isCurrent: true, workingIncomeMonthly: 6000 },
      ],
    }
    mockPlans = { data: [{ workingIncomeMonthly: 999 }] }
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    expect(
      (screen.getByLabelText("Gross salary") as HTMLInputElement).value,
    ).toBe("6000")
  })

  it("falls back to the primary plan's income when there is no work scenario", () => {
    mockScenarios = { data: [] }
    mockPlans = { data: [{ workingIncomeMonthly: 4200 }] }
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    expect(
      (screen.getByLabelText("Gross salary") as HTMLInputElement).value,
    ).toBe("4200")
  })

  it("leaves Gross salary empty when there is no scenario or plan income", () => {
    mockScenarios = { data: [] }
    mockPlans = { data: [] }
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    expect(
      (screen.getByLabelText("Gross salary") as HTMLInputElement).value,
    ).toBe("")
  })

  it("revalidates the portfolios list on save so the Wealth total refreshes", async () => {
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    fireEvent.change(screen.getByLabelText("Gross salary"), {
      target: { value: "4000" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => {
      expect(mockMutate).toHaveBeenCalledWith("/api/portfolios?inactive=true")
    })
  })

  it("lists private TRADE/ACCOUNT accounts in Pay into, not just cash balances", () => {
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    const payInto = screen.getByLabelText("Pay into")
    const labels = Array.from(payInto.querySelectorAll("option")).map(
      (o) => o.textContent,
    )
    // Generic cash balance still present
    expect(labels).toContain("SGD Cash")
    // Named private accounts now offered (bank + brokerage cash)
    expect(labels).toContain("DBS Savings (SGD)")
    expect(labels).toContain("Wise USD (USD)")
  })

  it("defaults Pay into to the reporting-currency account when no saved pref", () => {
    const prev = mockPreferences.preferences
    mockPreferences.preferences = {
      ...prev,
      defaultPayslipCashAssetId: undefined,
      reportingCurrencyCode: "SGD",
    }
    try {
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      // Reporting currency SGD → the SGD bank account is preferred over the
      // generic SGD cash balance.
      expect(
        (screen.getByLabelText("Pay into") as HTMLSelectElement).value,
      ).toBe("dbs-sgd")
    } finally {
      mockPreferences.preferences = prev
    }
  })

  it("defaults Pay into to the first account (never USD) when no reporting currency is set", () => {
    const prev = mockPreferences.preferences
    mockPreferences.preferences = {
      ...prev,
      defaultPayslipCashAssetId: undefined,
      reportingCurrencyCode: undefined,
    }
    try {
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      // No reporting currency → fall back to the first real account (the SGD
      // bank), NOT a hardcoded USD balance.
      expect(
        (screen.getByLabelText("Pay into") as HTMLSelectElement).value,
      ).toBe("dbs-sgd")
    } finally {
      mockPreferences.preferences = prev
    }
  })

  it("skips a saved Pay into the user no longer holds", () => {
    const prev = mockPreferences.preferences
    mockPreferences.preferences = {
      ...prev,
      defaultPayslipCashAssetId: "cash-deleted",
      reportingCurrencyCode: "SGD",
    }
    try {
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      expect(
        (screen.getByLabelText("Pay into") as HTMLSelectElement).value,
      ).toBe("dbs-sgd")
    } finally {
      mockPreferences.preferences = prev
    }
  })

  it("skips a saved Portfolio the user no longer holds", () => {
    mockPortfolios = masterPortfolios
    const prev = mockPreferences.preferences
    mockPreferences.preferences = {
      ...prev,
      defaultPayslipPortfolioId: "pf-deleted",
    }
    try {
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      fireEvent.change(screen.getByLabelText("Gross salary"), {
        target: { value: "4000" },
      })
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled()
    } finally {
      mockPreferences.preferences = prev
    }
  })

  it("defaults the Portfolio to the CPF-holding portfolio, over a different saved default", () => {
    mockConfigs = [{ assetId: "cpf-asset", policyType: "CPF" }]
    const prev = mockPreferences.preferences
    mockPreferences.preferences = {
      ...prev,
      defaultPayslipPortfolioId: "pf-other",
    }
    try {
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      // The CPF lookup resolves to pf-1 and wins over the stale saved default.
      expect(
        (screen.getByLabelText("Portfolio") as HTMLSelectElement).value,
      ).toBe("pf-1")
    } finally {
      mockPreferences.preferences = prev
    }
  })

  it("shows the Portfolio selector in master mode (more than one portfolio)", () => {
    mockPortfolios = masterPortfolios
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    expect(screen.getByLabelText("Portfolio")).toBeInTheDocument()
  })

  it("hides the Portfolio selector in zen mode (single portfolio auto-selected)", () => {
    mockPortfolios = zenPortfolios
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    // No selector to choose — the sole portfolio is targeted implicitly.
    expect(screen.queryByLabelText("Portfolio")).not.toBeInTheDocument()
  })

  it("auto-targets the sole portfolio in zen mode, even over a stale saved default", async () => {
    mockPortfolios = zenPortfolios
    const prev = mockPreferences.preferences
    // A stale saved default pointing at a since-deleted portfolio must NOT win
    // in zen mode — the selector is hidden, so the sole live portfolio has to
    // outrank it or the payslip posts to a dead id with no way to fix it.
    mockPreferences.preferences = {
      ...prev,
      defaultPayslipPortfolioId: "pf-deleted",
    }
    try {
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      fireEvent.change(screen.getByLabelText("Gross salary"), {
        target: { value: "4000" },
      })
      fireEvent.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() => {
        const trnCall = (global.fetch as jest.Mock).mock.calls.find(
          (c) => c[0] === "/api/payslips",
        )
        expect(trnCall).toBeDefined()
      })
      const trnCall = (global.fetch as jest.Mock).mock.calls.find(
        (c) => c[0] === "/api/payslips",
      )!
      expect(JSON.parse(trnCall[1].body).portfolioId).toBe("pf-1")
    } finally {
      mockPreferences.preferences = prev
    }
  })

  it("keeps the Portfolio selector when there are no portfolios (never strands the user)", () => {
    // Zero portfolios derives as zen, but there's nothing to auto-target, so
    // the picker must stay visible rather than hide with no recovery path.
    mockPortfolios = { data: [] } as typeof masterPortfolios
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    expect(screen.getByLabelText("Portfolio")).toBeInTheDocument()
  })

  it("shows the pension box whenever the user has a CPF plan, not gated on the live verdict", () => {
    mockConfigs = [{ assetId: "cpf-asset", policyType: "CPF" }]
    // hasDefinedContribution false on purpose — the plan's existence is the
    // signal, so the box still shows once a gross is entered.
    mockDc = {
      employeeContribution: 0,
      employerContribution: 0,
      employeeRate: 0,
      cappedSalary: 0,
      hasDefinedContribution: false,
      buckets: [{ code: "OA", amount: 0 }],
    }
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    fireEvent.change(screen.getByLabelText("Gross salary"), {
      target: { value: "6000" },
    })
    expect(screen.getByTestId("pension-section")).toBeInTheDocument()
  })

  it("shows the pension box on open for a CPF user, before any gross is typed", () => {
    mockConfigs = [{ assetId: "cpf-asset", policyType: "CPF" }]
    mockDc = undefined // not yet computed — box must still show
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    expect(screen.getByTestId("pension-section")).toBeInTheDocument()
    // No totals until a contribution is computed.
    expect(screen.queryByTestId("pension-total")).not.toBeInTheDocument()
  })

  it("hides the pension section when pay goes into a non-SGD account", () => {
    // CPF is paid in SGD: pay into a USD account carries no CPF.
    mockConfigs = [{ assetId: "cpf-asset", policyType: "CPF" }]
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    expect(screen.getByTestId("pension-section")).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText("Pay into"), {
      target: { value: "wise-usd" },
    })

    expect(screen.queryByTestId("pension-section")).not.toBeInTheDocument()
  })

  it("hides the pension section when there is no CPF asset", () => {
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    expect(screen.queryByTestId("pension-section")).not.toBeInTheDocument()
  })

  it("shows the pension section with bucket inputs when a CPF asset exists", () => {
    mockConfigs = [{ assetId: "cpf-asset", policyType: "CPF" }]
    mockDc = {
      employeeContribution: 1200,
      employerContribution: 1020,
      employeeRate: 0.2,
      cappedSalary: 6000,
      hasDefinedContribution: true,
      buckets: [
        { code: "OA", amount: 1380 },
        { code: "SA", amount: 360 },
        { code: "MA", amount: 660 },
      ],
    }
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    // Gross must be > 0 for the DC fetch to be meaningful; set it.
    fireEvent.change(screen.getByLabelText("Gross salary"), {
      target: { value: "6000" },
    })
    expect(screen.getByTestId("pension-section")).toBeInTheDocument()
    expect(screen.getByLabelText("CPF OA")).toBeInTheDocument()
    expect(screen.getByLabelText("CPF SA")).toBeInTheDocument()
    expect(screen.getByLabelText("CPF MA")).toBeInTheDocument()
  })

  it("shows a total contribution summing employee and employer", () => {
    mockConfigs = [{ assetId: "cpf-asset", policyType: "CPF" }]
    mockDc = {
      employeeContribution: 1200,
      employerContribution: 1020,
      employeeRate: 0.2,
      cappedSalary: 6000,
      hasDefinedContribution: true,
      buckets: [{ code: "OA", amount: 2220 }],
    }
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    fireEvent.change(screen.getByLabelText("Gross salary"), {
      target: { value: "6000" },
    })
    const total = screen.getByTestId("pension-total")
    // 1200 + 1020 = 2220
    expect(total).toHaveTextContent("2,220.00")
  })

  it("posts the payslip request with the employee contribution and overridden buckets", async () => {
    mockConfigs = [{ assetId: "cpf-asset", policyType: "CPF" }]
    mockDc = {
      employeeContribution: 1200,
      employerContribution: 1020,
      employeeRate: 0.2,
      cappedSalary: 6000,
      hasDefinedContribution: true,
      buckets: [
        { code: "OA", amount: 1380 },
        { code: "SA", amount: 360 },
        { code: "MA", amount: 660 },
      ],
    }
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    fireEvent.change(screen.getByLabelText("Gross salary"), {
      target: { value: "6000" },
    })
    fireEvent.change(screen.getByLabelText("Tax deducted"), {
      target: { value: "500" },
    })
    // Override the OA bucket.
    fireEvent.change(screen.getByLabelText("CPF OA"), {
      target: { value: "1500" },
    })

    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() => {
      const trnCall = (global.fetch as jest.Mock).mock.calls.find(
        (c) => c[0] === "/api/payslips",
      )
      expect(trnCall).toBeDefined()
    })

    const trnCall = (global.fetch as jest.Mock).mock.calls.find(
      (c) => c[0] === "/api/payslips",
    )!
    expect(trnCall[1].method).toBe("POST")
    expect(JSON.parse(trnCall[1].body)).toEqual({
      portfolioId: "pf-1",
      cashAssetId: "cash-sgd",
      tradeDate: todayIso(),
      grossSalary: 6000,
      tax: 500,
      cpfAssetId: "cpf-asset",
      buckets: { OA: 1500, SA: 360, MA: 660 },
    })
    // No legs are built in the browser any more.
    expect(
      (global.fetch as jest.Mock).mock.calls.find((c) => c[0] === "/api/trns"),
    ).toBeUndefined()

    // Prefs PATCH on save
    await waitFor(() => {
      const meCall = (global.fetch as jest.Mock).mock.calls.find(
        (c) => c[0] === "/api/me",
      )
      expect(meCall).toBeDefined()
      expect(meCall![1].method).toBe("PATCH")
    })
  })

  it("defaults Pay date to today", () => {
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    expect((screen.getByLabelText("Pay date") as HTMLInputElement).value).toBe(
      todayIso(),
    )
  })

  it("submits the chosen Pay date as the tradeDate", async () => {
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    fireEvent.change(screen.getByLabelText("Gross salary"), {
      target: { value: "4000" },
    })
    fireEvent.change(screen.getByLabelText("Tax deducted"), {
      target: { value: "300" },
    })
    fireEvent.change(screen.getByLabelText("Pay date"), {
      target: { value: "2026-08-25" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() => {
      const trnCall = (global.fetch as jest.Mock).mock.calls.find(
        (c) => c[0] === "/api/payslips",
      )
      expect(trnCall).toBeDefined()
    })
    const trnCall = (global.fetch as jest.Mock).mock.calls.find(
      (c) => c[0] === "/api/payslips",
    )!
    expect(JSON.parse(trnCall[1].body).tradeDate).toBe("2026-08-25")
  })

  it("blocks save when Pay date is cleared", () => {
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    fireEvent.change(screen.getByLabelText("Gross salary"), {
      target: { value: "4000" },
    })
    fireEvent.change(screen.getByLabelText("Pay date"), {
      target: { value: "" },
    })
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled()
  })

  it("sends salary and tax without CPF when there is no CPF asset", async () => {
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    fireEvent.change(screen.getByLabelText("Gross salary"), {
      target: { value: "4000" },
    })
    fireEvent.change(screen.getByLabelText("Tax deducted"), {
      target: { value: "300" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() => {
      const trnCall = (global.fetch as jest.Mock).mock.calls.find(
        (c) => c[0] === "/api/payslips",
      )
      expect(trnCall).toBeDefined()
    })
    const trnCall = (global.fetch as jest.Mock).mock.calls.find(
      (c) => c[0] === "/api/payslips",
    )!
    const body = JSON.parse(trnCall[1].body)
    expect(body.grossSalary).toBe(4000)
    expect(body.tax).toBe(300)
    expect(body.cpfAssetId).toBeNull()
    expect(body).not.toHaveProperty("employeeContribution")
    expect(body).not.toHaveProperty("buckets")
  })

  it("previews CPF from the gross and pay date, never an age", () => {
    mockConfigs = [{ assetId: "cpf-asset", policyType: "CPF" }]
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    fireEvent.change(screen.getByLabelText("Gross salary"), {
      target: { value: "6000" },
    })
    fireEvent.change(screen.getByLabelText("Pay date"), {
      target: { value: "2026-08-25" },
    })
    expect(mockPreview).toHaveBeenLastCalledWith(6000, "2026-08-25")
  })

  it("leaves an untouched CPF to the server: only the CPF asset is sent", async () => {
    mockConfigs = [{ assetId: "cpf-asset", policyType: "CPF" }]
    mockDc = {
      employeeContribution: 1200,
      employerContribution: 1020,
      employeeRate: 0.2,
      cappedSalary: 6000,
      hasDefinedContribution: true,
      buckets: [{ code: "OA", amount: 2220 }],
    }
    render(<PayslipModal modalOpen onClose={jest.fn()} />)
    fireEvent.change(screen.getByLabelText("Gross salary"), {
      target: { value: "6000" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() => {
      expect(
        (global.fetch as jest.Mock).mock.calls.find(
          (c) => c[0] === "/api/payslips",
        ),
      ).toBeDefined()
    })
    const trnCall = (global.fetch as jest.Mock).mock.calls.find(
      (c) => c[0] === "/api/payslips",
    )!
    const body = JSON.parse(trnCall[1].body)
    expect(body.cpfAssetId).toBe("cpf-asset")
    expect(body).not.toHaveProperty("employeeContribution")
    expect(body).not.toHaveProperty("buckets")
  })
  describe("recurring payslip", () => {
    const fetchCalls = (): unknown[][] => (global.fetch as jest.Mock).mock.calls
    const callTo = (url: string, method?: string): unknown[] | undefined =>
      fetchCalls().find(
        (c) =>
          c[0] === url &&
          (method === undefined ||
            (c[1] as RequestInit | undefined)?.method === method),
      )
    const activeRecurring = {
      id: "rp-1",
      portfolioId: "pf-2",
      cashAssetId: "dbs-sgd",
      grossSalary: 9000,
      tax: 250,
      dayOfMonth: 25,
      nextPayDate: "2026-12-25",
    }

    it("offers Repeat monthly on the Pay date's day", () => {
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      fireEvent.change(screen.getByLabelText("Pay date"), {
        target: { value: "2026-08-25" },
      })
      const repeat = screen.getByRole("checkbox", {
        name: /Repeat monthly on the 25th/,
      })
      expect(repeat).not.toBeChecked()
    })

    it("says a late day moves to the month's last day", () => {
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      fireEvent.change(screen.getByLabelText("Pay date"), {
        target: { value: "2026-08-31" },
      })
      expect(
        screen.getByRole("checkbox", {
          name: /Repeat monthly on the 31st, or the last day of shorter months/,
        }),
      ).toBeInTheDocument()
    })

    it("schedules the repeat before posting the payslip when ticked", async () => {
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      fireEvent.change(screen.getByLabelText("Gross salary"), {
        target: { value: "4000" },
      })
      fireEvent.change(screen.getByLabelText("Tax deducted"), {
        target: { value: "300" },
      })
      fireEvent.change(screen.getByLabelText("Pay date"), {
        target: { value: "2026-08-25" },
      })
      fireEvent.click(screen.getByRole("checkbox", { name: /Repeat monthly/ }))
      fireEvent.click(screen.getByRole("button", { name: "Save" }))

      await waitFor(() => expect(callTo("/api/payslips", "POST")).toBeDefined())
      const put = callTo("/api/payslips/recurring", "PUT")!
      expect(JSON.parse((put[1] as RequestInit).body as string)).toEqual({
        portfolioId: "pf-1",
        cashAssetId: "cash-sgd",
        grossSalary: 4000,
        tax: 300,
        dayOfMonth: 25,
        nextPayDate: "2026-09-25",
      })
      const urls = fetchCalls().map((c) => c[0])
      expect(urls.indexOf("/api/payslips/recurring")).toBeLessThan(
        urls.indexOf("/api/payslips"),
      )
    })

    it("does not schedule anything when Repeat monthly is not ticked", async () => {
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      fireEvent.change(screen.getByLabelText("Gross salary"), {
        target: { value: "4000" },
      })
      fireEvent.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() => expect(callTo("/api/payslips", "POST")).toBeDefined())
      expect(callTo("/api/payslips/recurring", "PUT")).toBeUndefined()
    })

    it("does not post the payslip when scheduling the repeat fails", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        statusText: "Bad Request",
        json: () => Promise.resolve({ message: "Portfolio not found" }),
      }) as unknown as typeof fetch
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      fireEvent.change(screen.getByLabelText("Gross salary"), {
        target: { value: "4000" },
      })
      fireEvent.click(screen.getByRole("checkbox", { name: /Repeat monthly/ }))
      fireEvent.click(screen.getByRole("button", { name: "Save" }))
      expect(await screen.findByText("Portfolio not found")).toBeInTheDocument()
      expect(callTo("/api/payslips", "POST")).toBeUndefined()
    })

    it("shows the active repeat with its next pay date and gross", () => {
      mockRecurring = { data: activeRecurring }
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      const banner = screen.getByTestId("recurring-payslip")
      expect(banner).toHaveTextContent("Repeats monthly")
      expect(banner).toHaveTextContent("9,000.00")
      expect(banner).toHaveTextContent(formatDate("2026-12-25"))
    })

    it("stops the repeat", async () => {
      mockRecurring = { data: activeRecurring }
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      fireEvent.click(screen.getByRole("button", { name: "Stop" }))
      await waitFor(() =>
        expect(callTo("/api/payslips/recurring", "DELETE")).toBeDefined(),
      )
      await waitFor(() =>
        expect(mockMutate).toHaveBeenCalledWith("/api/payslips/recurring"),
      )
    })

    it("edits the repeat without posting a payslip", async () => {
      mockRecurring = { data: activeRecurring }
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      fireEvent.click(screen.getByRole("button", { name: "Edit" }))

      expect(
        (screen.getByLabelText("Gross salary") as HTMLInputElement).value,
      ).toBe("9000")
      expect(
        (screen.getByLabelText("Pay date") as HTMLInputElement).value,
      ).toBe("2026-12-25")
      expect(
        (screen.getByLabelText("Portfolio") as HTMLSelectElement).value,
      ).toBe("pf-2")
      expect(
        (screen.getByLabelText("Pay into") as HTMLSelectElement).value,
      ).toBe("dbs-sgd")
      fireEvent.change(screen.getByLabelText("Gross salary"), {
        target: { value: "9500" },
      })
      fireEvent.click(screen.getByRole("button", { name: "Save repeat" }))

      await waitFor(() =>
        expect(callTo("/api/payslips/recurring", "PUT")).toBeDefined(),
      )
      const put = callTo("/api/payslips/recurring", "PUT")!
      expect(JSON.parse((put[1] as RequestInit).body as string)).toEqual({
        portfolioId: "pf-2",
        cashAssetId: "dbs-sgd",
        grossSalary: 9500,
        tax: 250,
        dayOfMonth: 25,
        nextPayDate: "2026-12-25",
      })
      expect(callTo("/api/payslips", "POST")).toBeUndefined()
    })

    it("targets the defaults when the repeat's portfolio and account are gone", async () => {
      mockRecurring = {
        data: {
          ...activeRecurring,
          portfolioId: "pf-gone",
          cashAssetId: "cash-gone",
        },
      }
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      fireEvent.click(screen.getByRole("button", { name: "Edit" }))
      fireEvent.click(screen.getByRole("button", { name: "Save repeat" }))

      await waitFor(() =>
        expect(callTo("/api/payslips/recurring", "PUT")).toBeDefined(),
      )
      const body = JSON.parse(
        (callTo("/api/payslips/recurring", "PUT")![1] as RequestInit)
          .body as string,
      )
      expect(body.portfolioId).toBe("pf-1")
      expect(body.cashAssetId).toBe("cash-sgd")
    })

    it("keeps a 31st pay day when editing a repeat clamped to a shorter month", async () => {
      mockRecurring = {
        data: { ...activeRecurring, dayOfMonth: 31, nextPayDate: "2026-11-30" },
      }
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      fireEvent.click(screen.getByRole("button", { name: "Edit" }))
      fireEvent.click(screen.getByRole("button", { name: "Save repeat" }))

      await waitFor(() =>
        expect(callTo("/api/payslips/recurring", "PUT")).toBeDefined(),
      )
      const body = JSON.parse(
        (callTo("/api/payslips/recurring", "PUT")![1] as RequestInit)
          .body as string,
      )
      expect(body.dayOfMonth).toBe(31)
      expect(body.nextPayDate).toBe("2026-11-30")
    })

    it("moves the pay day when the edited next pay date changes", async () => {
      mockRecurring = { data: activeRecurring }
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      fireEvent.click(screen.getByRole("button", { name: "Edit" }))
      fireEvent.change(screen.getByLabelText("Pay date"), {
        target: { value: "2026-12-10" },
      })
      fireEvent.click(screen.getByRole("button", { name: "Save repeat" }))

      await waitFor(() =>
        expect(callTo("/api/payslips/recurring", "PUT")).toBeDefined(),
      )
      const body = JSON.parse(
        (callTo("/api/payslips/recurring", "PUT")![1] as RequestInit)
          .body as string,
      )
      expect(body.dayOfMonth).toBe(10)
      expect(body.nextPayDate).toBe("2026-12-10")
    })
  })

  describe("editing a recorded payslip", () => {
    const fetchCalls = (): unknown[][] => (global.fetch as jest.Mock).mock.calls
    const callTo = (url: string, method?: string): unknown[] | undefined =>
      fetchCalls().find(
        (c) =>
          c[0] === url &&
          (method === undefined ||
            (c[1] as RequestInit | undefined)?.method === method),
      )
    const payslipUrl = "/api/payslips/ps-1/2026-11-25"
    const recorded = makePayslip({
      portfolioId: "pf-2",
      portfolioCode: "SECOND",
      cashAssetId: "dbs-sgd",
      tradeDate: "2026-10-27",
      grossSalary: 7000,
      tax: 400,
      employeeContribution: 1400,
      buckets: { OA: 1500, SA: 400, MA: 690 },
    })

    beforeEach(() => {
      mockConfigs = [{ assetId: "cpf-asset", policyType: "CPF" }]
      // A live recompute that disagrees with what was recorded.
      mockDc = {
        employeeContribution: 999,
        employerContribution: 888,
        employeeRate: 0.2,
        cappedSalary: 7000,
        hasDefinedContribution: true,
        buckets: [
          { code: "OA", amount: 1 },
          { code: "SA", amount: 2 },
          { code: "MA", amount: 3 },
        ],
      }
    })

    it("pre-fills every field from the recorded payslip", () => {
      render(<PayslipModal modalOpen payslip={recorded} onClose={jest.fn()} />)
      expect(screen.getByText("Edit Payslip")).toBeInTheDocument()
      const value = (label: string): string =>
        (screen.getByLabelText(label) as HTMLInputElement).value
      expect(value("Gross salary")).toBe("7000")
      expect(value("Tax deducted")).toBe("400")
      expect(value("Pay date")).toBe("2026-10-27")
      expect(value("Portfolio")).toBe("pf-2")
      expect(value("Pay into")).toBe("dbs-sgd")
      expect(value("Your contribution")).toBe("1400")
      expect(value("CPF OA")).toBe("1500")
      expect(value("CPF SA")).toBe("400")
      expect(value("CPF MA")).toBe("690")
    })

    it("notes how the recorded CPF was set", () => {
      render(
        <PayslipModal
          modalOpen
          payslip={{ ...recorded, cpfSource: "KEYED" }}
          onClose={jest.fn()}
        />,
      )
      expect(
        within(screen.getByTestId("pension-section")).getByText("Keyed"),
      ).toBeInTheDocument()
    })

    it("drops the recorded CPF source once the gross salary changes", () => {
      render(
        <PayslipModal
          modalOpen
          payslip={{ ...recorded, cpfSource: "KEYED" }}
          onClose={jest.fn()}
        />,
      )
      fireEvent.change(screen.getByLabelText("Gross salary"), {
        target: { value: "7500" },
      })
      expect(
        within(screen.getByTestId("pension-section")).queryByText("Keyed"),
      ).toBeNull()
    })

    it("drops the recorded CPF source once a CPF amount is keyed", () => {
      render(
        <PayslipModal
          modalOpen
          payslip={{ ...recorded, cpfSource: "CALCULATED" }}
          onClose={jest.fn()}
        />,
      )
      fireEvent.change(screen.getByLabelText("CPF OA"), {
        target: { value: "1600" },
      })
      expect(
        within(screen.getByTestId("pension-section")).queryByText("Calculated"),
      ).toBeNull()
    })

    it("leaves the recurring payslip alone", () => {
      mockRecurring = {
        data: {
          id: "rp-1",
          portfolioId: "pf-1",
          cashAssetId: "cash-sgd",
          grossSalary: 9000,
          tax: 0,
          dayOfMonth: 25,
          nextPayDate: "2026-12-25",
        },
      }
      render(<PayslipModal modalOpen payslip={recorded} onClose={jest.fn()} />)
      expect(screen.queryByTestId("recurring-payslip")).not.toBeInTheDocument()
      expect(
        screen.queryByRole("checkbox", { name: /Repeat monthly/ }),
      ).not.toBeInTheDocument()
    })

    it("saves an amend with PUT to the payslip and refreshes totals", async () => {
      const onClose = jest.fn()
      render(<PayslipModal modalOpen payslip={recorded} onClose={onClose} />)
      fireEvent.change(screen.getByLabelText("Gross salary"), {
        target: { value: "7500" },
      })
      fireEvent.change(screen.getByLabelText("Portfolio"), {
        target: { value: "pf-1" },
      })
      fireEvent.click(screen.getByRole("button", { name: "Save" }))

      await waitFor(() => expect(callTo(payslipUrl, "PUT")).toBeDefined())
      expect(
        JSON.parse(
          (callTo(payslipUrl, "PUT")![1] as RequestInit).body as string,
        ),
      ).toMatchObject({
        portfolioId: "pf-1",
        cashAssetId: "dbs-sgd",
        tradeDate: "2026-10-27",
        grossSalary: 7500,
        tax: 400,
        cpfAssetId: "cpf-asset",
      })
      expect(callTo("/api/payslips", "POST")).toBeUndefined()
      expect(callTo("/api/payslips/recurring")).toBeUndefined()
      expect(callTo("/api/me")).toBeUndefined()

      await waitFor(() =>
        expect(mockMutate).toHaveBeenCalledWith("/api/payslips"),
      )
      expect(mockMutate).toHaveBeenCalledWith(payslipUrl)
      // Both the portfolio it moved from and the one it moved to.
      expect(mockMutate).toHaveBeenCalledWith("/api/holdings/SECOND?asAt=today")
      expect(mockMutate).toHaveBeenCalledWith("/api/holdings/MAIN?asAt=today")
      expect(mockMutate).toHaveBeenCalledWith(
        "/api/holdings/aggregated?asAt=today",
      )
      expect(mockMutate).toHaveBeenCalledWith("/api/portfolios?inactive=true")
    })

    const putBody = async (): Promise<Record<string, unknown>> => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() => expect(callTo(payslipUrl, "PUT")).toBeDefined())
      return JSON.parse(
        (callTo(payslipUrl, "PUT")![1] as RequestInit).body as string,
      )
    }

    it("saves the recorded CPF when nothing that drives it changes", async () => {
      render(<PayslipModal modalOpen payslip={recorded} onClose={jest.fn()} />)
      fireEvent.change(screen.getByLabelText("Tax deducted"), {
        target: { value: "450" },
      })
      const body = await putBody()
      expect(body.employeeContribution).toBe(1400)
      expect(body.buckets).toEqual({ OA: 1500, SA: 400, MA: 690 })
    })

    it("recomputes CPF when the amend changes the gross salary", async () => {
      render(<PayslipModal modalOpen payslip={recorded} onClose={jest.fn()} />)
      fireEvent.change(screen.getByLabelText("Gross salary"), {
        target: { value: "7500" },
      })
      expect(
        (screen.getByLabelText("Your contribution") as HTMLInputElement).value,
      ).toBe("999")
      const body = await putBody()
      expect(body.cpfAssetId).toBe("cpf-asset")
      expect(body).not.toHaveProperty("employeeContribution")
      expect(body).not.toHaveProperty("buckets")
    })

    it.each([
      ["Pay into", "cash-sgd"],
      ["Pay date", "2026-10-28"],
    ])(
      "leaves CPF to the server when the amend changes %s",
      async (label, value) => {
        render(
          <PayslipModal modalOpen payslip={recorded} onClose={jest.fn()} />,
        )
        fireEvent.change(screen.getByLabelText(label), { target: { value } })
        const body = await putBody()
        expect(body.cpfAssetId).toBe("cpf-asset")
        expect(body).not.toHaveProperty("employeeContribution")
        expect(body).not.toHaveProperty("buckets")
      },
    )

    it.each([["Portfolio", "pf-1"]])(
      "keeps the recorded CPF when the amend changes %s",
      async (label, value) => {
        render(
          <PayslipModal modalOpen payslip={recorded} onClose={jest.fn()} />,
        )
        fireEvent.change(screen.getByLabelText(label), { target: { value } })
        const body = await putBody()
        expect(body.employeeContribution).toBe(1400)
        expect(body.buckets).toEqual({ OA: 1500, SA: 400, MA: 690 })
      },
    )

    it("still takes a manual CPF override after a recompute", async () => {
      render(<PayslipModal modalOpen payslip={recorded} onClose={jest.fn()} />)
      fireEvent.change(screen.getByLabelText("Gross salary"), {
        target: { value: "7500" },
      })
      fireEvent.change(screen.getByLabelText("Your contribution"), {
        target: { value: "1000" },
      })
      fireEvent.change(screen.getByLabelText("CPF OA"), {
        target: { value: "50" },
      })
      const body = await putBody()
      expect(body.employeeContribution).toBe(1000)
      expect(body.buckets).toEqual({ OA: 50, SA: 2, MA: 3 })
    })

    it("saves edited CPF amounts", async () => {
      render(<PayslipModal modalOpen payslip={recorded} onClose={jest.fn()} />)
      fireEvent.change(screen.getByLabelText("Your contribution"), {
        target: { value: "1300" },
      })
      fireEvent.change(screen.getByLabelText("CPF OA"), {
        target: { value: "1400" },
      })
      fireEvent.click(screen.getByRole("button", { name: "Save" }))

      await waitFor(() => expect(callTo(payslipUrl, "PUT")).toBeDefined())
      const body = JSON.parse(
        (callTo(payslipUrl, "PUT")![1] as RequestInit).body as string,
      )
      expect(body.employeeContribution).toBe(1300)
      expect(body.buckets).toEqual({ OA: 1400, SA: 400, MA: 690 })
    })

    it("keeps the recorded CPF while the CPF plan is still loading", async () => {
      mockConfigs = []
      mockDc = undefined
      render(<PayslipModal modalOpen payslip={recorded} onClose={jest.fn()} />)
      fireEvent.click(screen.getByRole("button", { name: "Save" }))

      await waitFor(() => expect(callTo(payslipUrl, "PUT")).toBeDefined())
      const body = JSON.parse(
        (callTo(payslipUrl, "PUT")![1] as RequestInit).body as string,
      )
      expect(body.cpfAssetId).toBe("cpf-asset")
      expect(body.employeeContribution).toBe(1400)
      expect(body.buckets).toEqual({ OA: 1500, SA: 400, MA: 690 })
    })

    it("drops CPF when the amend moves pay into a non-SGD account", async () => {
      render(<PayslipModal modalOpen payslip={recorded} onClose={jest.fn()} />)
      fireEvent.change(screen.getByLabelText("Pay into"), {
        target: { value: "wise-usd" },
      })
      fireEvent.click(screen.getByRole("button", { name: "Save" }))

      await waitFor(() => expect(callTo(payslipUrl, "PUT")).toBeDefined())
      const body = JSON.parse(
        (callTo(payslipUrl, "PUT")![1] as RequestInit).body as string,
      )
      expect(body.cpfAssetId).toBeNull()
      expect(body).not.toHaveProperty("buckets")
    })

    it("shows the server's message when the amend is refused", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        statusText: "Bad Request",
        json: () => Promise.resolve({ message: "Portfolio not writable" }),
      }) as unknown as typeof fetch
      render(<PayslipModal modalOpen payslip={recorded} onClose={jest.fn()} />)
      fireEvent.click(screen.getByRole("button", { name: "Save" }))
      expect(
        await screen.findByText("Portfolio not writable"),
      ).toBeInTheDocument()
    })

    it("deletes the payslip once confirmed", async () => {
      const onClose = jest.fn()
      render(<PayslipModal modalOpen payslip={recorded} onClose={onClose} />)
      fireEvent.click(screen.getByRole("button", { name: "Delete payslip" }))
      expect(callTo(payslipUrl, "DELETE")).toBeUndefined()
      fireEvent.click(screen.getByRole("button", { name: "Delete" }))

      await waitFor(() => expect(callTo(payslipUrl, "DELETE")).toBeDefined())
      await waitFor(() => expect(onClose).toHaveBeenCalled())
      expect(mockMutate).toHaveBeenCalledWith("/api/payslips")
      expect(mockMutate).toHaveBeenCalledWith(payslipUrl)
      expect(mockMutate).toHaveBeenCalledWith("/api/holdings/SECOND?asAt=today")
    })

    it("cannot save while the delete is in flight", async () => {
      global.fetch = jest.fn((url: string, init?: RequestInit) =>
        init?.method === "DELETE"
          ? new Promise(() => {})
          : Promise.resolve({ ok: true, json: () => Promise.resolve({}) }),
      ) as unknown as typeof fetch
      render(<PayslipModal modalOpen payslip={recorded} onClose={jest.fn()} />)
      fireEvent.click(screen.getByRole("button", { name: "Delete payslip" }))
      fireEvent.click(screen.getByRole("button", { name: "Delete" }))
      await waitFor(() => expect(callTo(payslipUrl, "DELETE")).toBeDefined())
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled()
    })

    it("offers no delete when recording a new payslip", () => {
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      expect(
        screen.queryByRole("button", { name: "Delete payslip" }),
      ).not.toBeInTheDocument()
    })
  })
  describe("prefill from the work plan's payslip template", () => {
    const value = (label: string): string =>
      (screen.getByLabelText(label) as HTMLInputElement).value
    const template = makePayslipTemplate({
      payDay: 31,
      payDate: "2026-11-30",
      grossSalary: 8000,
      tax: 900,
      portfolioId: "pf-2",
      cashAssetId: "dbs-sgd",
    })

    it("opens a new payslip on the pay date the server resolved for the template", () => {
      mockScenarios = {
        data: [makeWorkScenario({ payslipTemplate: template })],
      }
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      expect(value("Pay date")).toBe("2026-11-30")
    })

    it("opens a new payslip with the template's amounts and accounts over the saved preferences", () => {
      mockScenarios = {
        data: [makeWorkScenario({ payslipTemplate: template })],
      }
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      expect(value("Gross salary")).toBe("8000")
      expect(value("Tax deducted")).toBe("900")
      expect(value("Portfolio")).toBe("pf-2")
      expect(value("Pay into")).toBe("dbs-sgd")
    })

    it("applies a template that arrives after the dialog opened", async () => {
      mockScenarios = { data: [makeWorkScenario()] }
      const { rerender } = render(
        <PayslipModal modalOpen onClose={jest.fn()} />,
      )
      expect(value("Gross salary")).toBe("7500")

      mockScenarios = {
        data: [makeWorkScenario({ payslipTemplate: template })],
      }
      rerender(<PayslipModal modalOpen onClose={jest.fn()} />)

      expect(value("Tax deducted")).toBe("900")
      expect(value("Pay date")).toBe("2026-11-30")
      // Gross salary has focus on open, so it shows the late value on blur;
      // what it posts is the template's.
      fireEvent.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() => {
        const post = (global.fetch as jest.Mock).mock.calls.find(
          (c) => c[0] === "/api/payslips",
        )
        expect(JSON.parse(post![1].body).grossSalary).toBe(8000)
      })
    })

    it("keeps today, the plan income and the saved preferences when there is no template", () => {
      mockScenarios = { data: [makeWorkScenario({ payslipTemplate: null })] }
      render(<PayslipModal modalOpen onClose={jest.fn()} />)
      expect(value("Pay date")).toBe(todayIso())
      expect(value("Gross salary")).toBe("7500")
      expect(value("Tax deducted")).toBe("")
      expect(value("Portfolio")).toBe("pf-1")
      expect(value("Pay into")).toBe("cash-sgd")
    })

    it("amends a recorded payslip from its own values, not the template", () => {
      mockScenarios = {
        data: [makeWorkScenario({ payslipTemplate: template })],
      }
      const recorded = makePayslip({
        portfolioId: "pf-1",
        cashAssetId: "cash-sgd",
        tradeDate: "2026-10-27",
        grossSalary: 7000,
        tax: 400,
      })
      render(<PayslipModal modalOpen payslip={recorded} onClose={jest.fn()} />)
      expect(value("Pay date")).toBe("2026-10-27")
      expect(value("Gross salary")).toBe("7000")
      expect(value("Tax deducted")).toBe("400")
      expect(value("Portfolio")).toBe("pf-1")
      expect(value("Pay into")).toBe("cash-sgd")
    })

    it("keeps a typed Tax when the template arrives late", () => {
      mockScenarios = { data: [makeWorkScenario()] }
      const { rerender } = render(
        <PayslipModal modalOpen onClose={jest.fn()} />,
      )
      fireEvent.change(screen.getByLabelText("Tax deducted"), {
        target: { value: "123" },
      })
      fireEvent.blur(screen.getByLabelText("Tax deducted"))

      mockScenarios = {
        data: [makeWorkScenario({ payslipTemplate: template })],
      }
      rerender(<PayslipModal modalOpen onClose={jest.fn()} />)

      expect(value("Tax deducted")).toBe("123")
      expect(value("Pay date")).toBe("2026-11-30")
    })

    it("revalidates the work plans after saving, and a reopen shows the stored template", async () => {
      mockScenarios = {
        data: [makeWorkScenario({ payslipTemplate: template })],
      }
      const { rerender } = render(
        <PayslipModal modalOpen onClose={jest.fn()} />,
      )
      fireEvent.click(screen.getByRole("button", { name: "Save" }))

      await waitFor(() =>
        expect(mockMutate).toHaveBeenCalledWith(workScenariosKey),
      )
      // A plain revalidation: no cache data written by the browser.
      expect(
        mockMutate.mock.calls.filter((c) => c[0] === workScenariosKey),
      ).toEqual([[workScenariosKey]])
      expect(
        (global.fetch as jest.Mock).mock.calls.filter((c) =>
          String(c[0]).includes("work-scenarios"),
        ),
      ).toEqual([])

      // The revalidated fetch returns the template svc-retire stored.
      mockScenarios = {
        data: [
          makeWorkScenario({
            payslipTemplate: makePayslipTemplate({
              payDay: 12,
              payDate: "2026-12-12",
              grossSalary: 8100,
              tax: 950,
            }),
          }),
        ],
      }
      rerender(<PayslipModal modalOpen={false} onClose={jest.fn()} />)
      rerender(<PayslipModal modalOpen onClose={jest.fn()} />)

      expect(value("Pay date")).toBe("2026-12-12")
      expect(value("Gross salary")).toBe("8100")
      expect(value("Tax deducted")).toBe("950")
    })
  })
})
