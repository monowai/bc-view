import React from "react"
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { mutate } from "swr"
import PayslipTemplateDialog from "../PayslipTemplateDialog"
import {
  makePayslipTemplate,
  makeWorkScenario,
} from "@test-fixtures/independence"
import { makeAsset, SGD } from "@test-fixtures/asset"
import { makePortfolio } from "@test-fixtures/portfolio"
import type { WorkScenario } from "types/independence"
import { formatDate } from "@lib/formatters"

let mockScenarios: WorkScenario[] | undefined = []
// Everything else SWR serves, by key: portfolios, accounts, where-held.
let mockSwrData: Record<string, unknown> = {}
// Keys whose first fetch has not settled.
let mockLoadingKeys: string[] = []
let mockPreferences: { preferences: Record<string, unknown> | null } = {
  preferences: null,
}

jest.mock("swr", () => ({
  __esModule: true,
  default: (key: string | null) => ({
    data:
      key === "/api/independence/work-scenarios"
        ? mockScenarios && { data: mockScenarios }
        : key
          ? mockSwrData[key]
          : undefined,
    error: undefined,
    isLoading: !!key && mockLoadingKeys.includes(key),
  }),
  mutate: jest.fn(),
}))

jest.mock("@contexts/UserPreferencesContext", () => ({
  useUserPreferences: () => mockPreferences,
}))

const dbsSgd = makeAsset({
  id: "acc-dbs",
  code: "DBS",
  name: "DBS Savings",
  priceSymbol: "SGD",
  market: { code: "PRIVATE", name: "Private", currency: SGD },
})

const putCalls = (): unknown[][] =>
  (global.fetch as jest.Mock).mock.calls.filter(
    (c) => (c[1] as RequestInit | undefined)?.method === "PUT",
  )

describe("PayslipTemplateDialog", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockSwrData = {}
    mockLoadingKeys = []
    mockPreferences = { preferences: null }
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    }) as unknown as typeof fetch
  })

  it("shows the current work plan's payslip", () => {
    mockScenarios = [
      makeWorkScenario({ id: "old", isCurrent: false }),
      makeWorkScenario({
        id: "ws1",
        payslipTemplate: makePayslipTemplate({
          payDay: 25,
          grossSalary: 6000,
          tax: 500,
        }),
      }),
    ]
    render(<PayslipTemplateDialog onClose={() => {}} />)
    expect(screen.getByLabelText("Pay day")).toHaveValue(25)
    expect(screen.getByLabelText("Payslip gross")).toHaveValue("6000")
    expect(screen.getByLabelText("Payslip tax")).toHaveValue("500")
  })

  it("PUTs the edited payslip to the current work plan and closes", async () => {
    mockScenarios = [
      makeWorkScenario({
        id: "ws1",
        payslipTemplate: makePayslipTemplate({
          payDay: 25,
          grossSalary: 6000,
          tax: 500,
          portfolioId: "pf-1",
          cashAssetId: "cash-sgd",
        }),
      }),
    ]
    const onClose = jest.fn()
    render(<PayslipTemplateDialog onClose={onClose} />)
    fireEvent.change(screen.getByLabelText("Pay day"), {
      target: { value: "15" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const [url, init] = putCalls()[0] as [string, RequestInit]
    expect(url).toBe("/api/independence/work-scenarios/ws1/payslip-template")
    expect(JSON.parse(String(init.body))).toEqual({
      payDay: 15,
      grossSalary: 6000,
      tax: 500,
      portfolioId: "pf-1",
      cashAssetId: "cash-sgd",
    })
    expect(mutate).toHaveBeenCalledWith("/api/independence/work-scenarios")
  })

  it("shows the pay after tax: salary less tax taken off", () => {
    mockScenarios = [
      makeWorkScenario({
        id: "ws1",
        payslipTemplate: makePayslipTemplate({ grossSalary: 6000, tax: 500 }),
      }),
    ]
    render(<PayslipTemplateDialog onClose={() => {}} />)
    expect(screen.getByTestId("payslip-net")).toHaveTextContent("5,500.00")
    fireEvent.change(screen.getByLabelText("Payslip tax"), {
      target: { value: "800" },
    })
    fireEvent.blur(screen.getByLabelText("Payslip tax"))
    expect(screen.getByTestId("payslip-net")).toHaveTextContent("5,200.00")
  })

  it("names the net as after tax, not what reaches the account", () => {
    mockScenarios = [
      makeWorkScenario({ id: "ws1", payslipTemplate: makePayslipTemplate() }),
    ]
    render(<PayslipTemplateDialog onClose={() => {}} />)
    expect(screen.queryByText("Paid into your account")).not.toBeInTheDocument()
    fireEvent.mouseEnter(screen.getByText("After tax"))
    expect(
      screen.getByText(
        "Before CPF, KiwiSaver or other deductions, taken off when you enter each payslip",
      ),
    ).toBeInTheDocument()
  })

  it("starts a new payslip from the work plan's income, with no tax deducted", () => {
    mockScenarios = [
      makeWorkScenario({
        id: "ws1",
        workingIncomeMonthly: 7500,
        taxesMonthly: 700,
        payslipTemplate: null,
      }),
    ]
    render(<PayslipTemplateDialog onClose={() => {}} />)
    expect(screen.getByLabelText("Payslip gross")).toHaveValue("7500")
    // The work plan's taxes may be paid outside the payslip, as Singapore's
    // terminal tax is; only what the payslip deducts belongs here.
    expect(screen.getByLabelText("Payslip tax")).toHaveValue("")
    expect(screen.getByText("Tax taken off")).toBeInTheDocument()
  })

  it("asks for the portfolio and pay-into account before saving a new payslip", async () => {
    mockScenarios = [makeWorkScenario({ id: "ws1", payslipTemplate: null })]
    const onClose = jest.fn()
    render(<PayslipTemplateDialog onClose={onClose} />)
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    expect(
      await screen.findByText(/portfolio and account the payslip is paid into/),
    ).toBeInTheDocument()
    expect(putCalls()).toHaveLength(0)
    expect(onClose).not.toHaveBeenCalled()
  })

  it("shows svc-retire's message when the save is refused", async () => {
    mockScenarios = [
      makeWorkScenario({ id: "ws1", payslipTemplate: makePayslipTemplate() }),
    ]
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: () => Promise.resolve({ message: "Pay day must be 1 to 31" }),
      text: () => Promise.resolve('{"message":"Pay day must be 1 to 31"}'),
    }) as unknown as typeof fetch
    const onClose = jest.fn()
    render(<PayslipTemplateDialog onClose={onClose} />)
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    expect(
      await screen.findByText(/Pay day must be 1 to 31/),
    ).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it("refuses a pay day outside 1 to 31 without saving", async () => {
    mockScenarios = [
      makeWorkScenario({ id: "ws1", payslipTemplate: makePayslipTemplate() }),
    ]
    const onClose = jest.fn()
    render(<PayslipTemplateDialog onClose={onClose} />)
    fireEvent.change(screen.getByLabelText("Pay day"), {
      target: { value: "0" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    expect(
      await screen.findByText(/Pay day must be 1 to 31/),
    ).toBeInTheDocument()
    expect(putCalls()).toHaveLength(0)
    expect(onClose).not.toHaveBeenCalled()
  })

  it("moves a stored or picked portfolio to the one holding a newly chosen account", async () => {
    mockScenarios = [
      makeWorkScenario({
        id: "ws1",
        payslipTemplate: makePayslipTemplate({
          portfolioId: "pf-1",
          cashAssetId: "cash-sgd",
        }),
      }),
    ]
    mockSwrData = {
      "/api/portfolios?inactive=true": {
        data: [makePortfolio({ id: "pf-1" }), makePortfolio({ id: "pf-2" })],
      },
      "/api/assets?category=ACCOUNT": { data: [dbsSgd] },
      "/api/assets/acc-dbs/positions?date=today": {
        data: [{ portfolio: makePortfolio({ id: "pf-2" }) }],
      },
    }
    const onClose = jest.fn()
    render(<PayslipTemplateDialog onClose={onClose} />)
    fireEvent.change(screen.getByLabelText("Payslip portfolio"), {
      target: { value: "pf-1" },
    })
    fireEvent.change(screen.getByLabelText("Payslip pay into"), {
      target: { value: "acc-dbs" },
    })

    expect(screen.getByLabelText("Payslip portfolio")).toHaveValue("pf-2")
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(
      JSON.parse(String((putCalls()[0] as [string, RequestInit])[1].body)),
    ).toMatchObject({ portfolioId: "pf-2", cashAssetId: "acc-dbs" })
  })

  describe("where a new payslip goes", () => {
    const savedBody = async (onClose: jest.Mock): Promise<unknown> => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() => expect(onClose).toHaveBeenCalled())
      return JSON.parse(
        String((putCalls()[0] as [string, RequestInit])[1].body),
      )
    }

    beforeEach(() => {
      mockScenarios = [makeWorkScenario({ id: "ws1", payslipTemplate: null })]
    })

    it("asks no portfolio of a single-portfolio user and pays into it", async () => {
      mockSwrData = {
        "/api/portfolios?inactive=true": {
          data: [makePortfolio({ id: "pf-only" })],
        },
        "/api/assets?category=ACCOUNT": { data: [dbsSgd] },
      }
      const onClose = jest.fn()
      render(<PayslipTemplateDialog onClose={onClose} />)

      expect(
        screen.queryByLabelText("Payslip portfolio"),
      ).not.toBeInTheDocument()
      expect(await savedBody(onClose)).toMatchObject({
        portfolioId: "pf-only",
        cashAssetId: "acc-dbs",
      })
    })

    it("starts from the portfolio holding the private cash account", async () => {
      mockPreferences = { preferences: { reportingCurrencyCode: "SGD" } }
      mockSwrData = {
        "/api/portfolios?inactive=true": {
          data: [makePortfolio({ id: "pf-1" }), makePortfolio({ id: "pf-2" })],
        },
        "/api/assets?category=ACCOUNT": { data: [dbsSgd] },
        "/api/assets/acc-dbs/positions?date=today": {
          data: [{ portfolio: makePortfolio({ id: "pf-2" }) }],
        },
      }
      const onClose = jest.fn()
      render(<PayslipTemplateDialog onClose={onClose} />)

      expect(screen.getByLabelText("Payslip portfolio")).toHaveValue("pf-2")
      expect(await savedBody(onClose)).toMatchObject({
        portfolioId: "pf-2",
        cashAssetId: "acc-dbs",
      })
    })
  })

  describe("repeat each month", () => {
    const recurringKey = "/api/payslips/recurring"
    const callTo = (method: string): unknown[] | undefined =>
      (global.fetch as jest.Mock).mock.calls.find(
        (c) =>
          c[0] === recurringKey &&
          (c[1] as RequestInit | undefined)?.method === method,
      )
    const repeatBox = (): HTMLElement =>
      screen.getByRole("checkbox", { name: /Repeat each month/ })
    const scheduled = {
      id: "rp-1",
      portfolioId: "pf-1",
      cashAssetId: "cash-sgd",
      grossSalary: 6000,
      tax: 500,
      dayOfMonth: 25,
      nextPayDate: "2027-01-25",
    }

    beforeEach(() => {
      jest.useFakeTimers({
        now: new Date(2026, 11, 5, 10),
        doNotFake: [
          "nextTick",
          "setImmediate",
          "setTimeout",
          "setInterval",
          "queueMicrotask",
        ],
      })
      mockScenarios = [
        makeWorkScenario({
          id: "ws1",
          payslipTemplate: makePayslipTemplate({
            payDay: 25,
            grossSalary: 6000,
            tax: 500,
            portfolioId: "pf-1",
            cashAssetId: "cash-sgd",
          }),
        }),
      ]
    })

    afterEach(() => jest.useRealTimers())

    it("schedules the payslip from the next pay day when ticked", async () => {
      mockSwrData = { [recurringKey]: { data: null } }
      const onClose = jest.fn()
      render(<PayslipTemplateDialog onClose={onClose} />)
      expect(repeatBox()).not.toBeChecked()
      fireEvent.click(repeatBox())
      fireEvent.click(screen.getByRole("button", { name: "Save" }))

      await waitFor(() => expect(onClose).toHaveBeenCalled())
      const put = callTo("PUT") as [string, RequestInit]
      expect(JSON.parse(String(put[1].body))).toEqual({
        portfolioId: "pf-1",
        cashAssetId: "cash-sgd",
        grossSalary: 6000,
        tax: 500,
        dayOfMonth: 25,
        nextPayDate: "2026-12-25",
      })
      expect(mutate).toHaveBeenCalledWith(recurringKey)
    })

    it("waits for a scheduled repeat to load before it can save", () => {
      mockLoadingKeys = [recurringKey]
      render(<PayslipTemplateDialog onClose={() => {}} />)
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled()
    })

    it("sits with the pay day in Monthly Pay", () => {
      mockSwrData = { [recurringKey]: { data: null } }
      render(<PayslipTemplateDialog onClose={() => {}} />)
      const pay = screen.getByRole("region", { name: "Monthly Pay" })
      expect(
        within(pay).getByRole("checkbox", { name: /Repeat each month/ }),
      ).toBeInTheDocument()
    })

    it("schedules nothing when left unticked", async () => {
      mockSwrData = { [recurringKey]: { data: null } }
      const onClose = jest.fn()
      render(<PayslipTemplateDialog onClose={onClose} />)
      fireEvent.click(screen.getByRole("button", { name: "Save" }))

      await waitFor(() => expect(onClose).toHaveBeenCalled())
      expect(callTo("PUT")).toBeUndefined()
      expect(callTo("DELETE")).toBeUndefined()
    })

    it("shows a scheduled repeat ticked, with its next payslip", () => {
      mockSwrData = { [recurringKey]: { data: scheduled } }
      render(<PayslipTemplateDialog onClose={() => {}} />)
      expect(repeatBox()).toBeChecked()
      expect(
        screen.getByText(`Next payslip ${formatDate("2027-01-25")}`),
      ).toBeInTheDocument()
    })

    it("keeps the scheduled date while the pay day is unchanged", async () => {
      mockSwrData = { [recurringKey]: { data: scheduled } }
      const onClose = jest.fn()
      render(<PayslipTemplateDialog onClose={onClose} />)
      fireEvent.change(screen.getByLabelText("Payslip gross"), {
        target: { value: "6500" },
      })
      fireEvent.blur(screen.getByLabelText("Payslip gross"))
      fireEvent.click(screen.getByRole("button", { name: "Save" }))

      await waitFor(() => expect(onClose).toHaveBeenCalled())
      const put = callTo("PUT") as [string, RequestInit]
      expect(JSON.parse(String(put[1].body))).toMatchObject({
        grossSalary: 6500,
        dayOfMonth: 25,
        nextPayDate: "2027-01-25",
      })
    })

    it("says the payslip was saved when only the repeat fails", async () => {
      mockSwrData = { [recurringKey]: { data: null } }
      global.fetch = jest.fn((url: string) =>
        Promise.resolve(
          url === recurringKey
            ? {
                ok: false,
                status: 500,
                json: () => Promise.resolve({}),
                text: () => Promise.resolve(""),
              }
            : { ok: true, json: () => Promise.resolve({}) },
        ),
      ) as unknown as typeof fetch
      const onClose = jest.fn()
      render(<PayslipTemplateDialog onClose={onClose} />)
      fireEvent.click(repeatBox())
      fireEvent.click(screen.getByRole("button", { name: "Save" }))

      expect(
        await screen.findByText("Payslip saved. Failed to repeat the payslip"),
      ).toBeInTheDocument()
      expect(onClose).not.toHaveBeenCalled()
    })

    it("stops the repeat when unticked", async () => {
      mockSwrData = { [recurringKey]: { data: scheduled } }
      const onClose = jest.fn()
      render(<PayslipTemplateDialog onClose={onClose} />)
      fireEvent.click(repeatBox())
      fireEvent.click(screen.getByRole("button", { name: "Save" }))

      await waitFor(() => expect(onClose).toHaveBeenCalled())
      expect(callTo("DELETE")).toBeDefined()
      expect(callTo("PUT")).toBeUndefined()
    })
  })

  it("keeps its explainers in tooltips until hovered", () => {
    mockScenarios = [
      makeWorkScenario({ id: "ws1", payslipTemplate: makePayslipTemplate() }),
    ]
    render(<PayslipTemplateDialog onClose={() => {}} />)
    expect(
      screen.queryByText("Short months pay on their last day"),
    ).not.toBeInTheDocument()
    fireEvent.mouseEnter(screen.getByText("Pay day"))
    expect(
      screen.getByText("Short months pay on their last day"),
    ).toBeInTheDocument()
  })

  it("points to Independence when there is no current work plan", () => {
    mockScenarios = [makeWorkScenario({ id: "old", isCurrent: false })]
    render(<PayslipTemplateDialog onClose={() => {}} />)
    expect(screen.getByText(/needs a current work plan/)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /Independence/ })).toHaveAttribute(
      "href",
      "/independence?view=work",
    )
    expect(screen.queryByRole("button", { name: "Save" })).toBeDisabled()
  })
})
