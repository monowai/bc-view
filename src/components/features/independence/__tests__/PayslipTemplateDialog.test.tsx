import React from "react"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { mutate } from "swr"
import PayslipTemplateDialog from "../PayslipTemplateDialog"
import {
  makePayslipTemplate,
  makeWorkScenario,
} from "@test-fixtures/independence"
import type { WorkScenario } from "types/independence"

let mockScenarios: WorkScenario[] | undefined = []

jest.mock("swr", () => ({
  __esModule: true,
  default: (key: string | null) => ({
    data:
      key === "/api/independence/work-scenarios"
        ? mockScenarios && { data: mockScenarios }
        : undefined,
    error: undefined,
  }),
  mutate: jest.fn(),
}))

const putCalls = (): unknown[][] =>
  (global.fetch as jest.Mock).mock.calls.filter(
    (c) => (c[1] as RequestInit | undefined)?.method === "PUT",
  )

describe("PayslipTemplateDialog", () => {
  beforeEach(() => {
    jest.clearAllMocks()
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

  it("shows the net pay of gross less tax deducted", () => {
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
    expect(screen.getByText("Tax deducted")).toBeInTheDocument()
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
