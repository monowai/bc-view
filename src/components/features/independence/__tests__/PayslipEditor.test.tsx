import React from "react"
import { render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import useSWR from "swr"
import PayslipEditor from "../PayslipEditor"
import { makePayslip } from "@test-fixtures/beancounter"

jest.mock("swr", () => ({
  __esModule: true,
  default: jest.fn(),
  mutate: jest.fn(),
}))
jest.mock("../PayslipModal", () => ({
  __esModule: true,
  default: ({
    payslip,
  }: {
    payslip?: { batch: string; grossSalary: number }
  }) => (
    <div>
      payslip {payslip?.batch} {payslip?.grossSalary}
    </div>
  ),
}))

const serve = (state: object): void => {
  ;(useSWR as jest.Mock).mockReturnValue({
    data: undefined,
    error: undefined,
    isLoading: false,
    ...state,
  })
}

describe("PayslipEditor", () => {
  it("loads the payslip by batch and pay date, then opens it for amending", () => {
    serve({ data: { data: makePayslip({ batch: "rp-1", grossSalary: 7000 }) } })
    render(
      <PayslipEditor batch="rp-1" payDate="2026-11-25" onClose={jest.fn()} />,
    )
    expect(useSWR).toHaveBeenCalledWith(
      "/api/payslips/rp-1/2026-11-25",
      expect.any(Function),
    )
    expect(screen.getByText("payslip rp-1 7000")).toBeInTheDocument()
  })

  it("shows a loader while the payslip loads", () => {
    serve({ isLoading: true })
    render(
      <PayslipEditor batch="rp-1" payDate="2026-11-25" onClose={jest.fn()} />,
    )
    expect(screen.getByText("Loading…")).toBeInTheDocument()
  })

  it("says the payslip is gone when the load returns none", () => {
    serve({ data: { data: undefined } })
    render(
      <PayslipEditor batch="rp-1" payDate="2026-11-25" onClose={jest.fn()} />,
    )
    expect(screen.getByText(/payslip was not found/)).toBeInTheDocument()
    expect(screen.queryByText("Loading…")).not.toBeInTheDocument()
  })

  it("says so when the payslip cannot be loaded", () => {
    serve({ error: { message: "Payslip not found" } })
    render(
      <PayslipEditor batch="rp-1" payDate="2026-11-25" onClose={jest.fn()} />,
    )
    expect(screen.getByText("Payslip not found")).toBeInTheDocument()
    expect(screen.queryByText(/^payslip /)).not.toBeInTheDocument()
  })
})
