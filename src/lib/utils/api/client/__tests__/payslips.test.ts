import {
  createPayslip,
  deletePayslip,
  payslipCpfKey,
  payslipKey,
  payslipsKey,
  updatePayslip,
} from "@utils/api/client/payslips"
import { PayslipRequest } from "types/beancounter"

const request: PayslipRequest = {
  portfolioId: "pf-1",
  cashAssetId: "cash-sgd",
  tradeDate: "2026-11-25",
  grossSalary: 6000,
  tax: 0,
  cpfAssetId: null,
}

describe("payslip api", () => {
  let fetchMock: jest.Mock
  beforeEach(() => {
    fetchMock = jest.fn().mockResolvedValue({ ok: true })
    global.fetch = fetchMock as unknown as typeof fetch
  })

  it("keys the CPF preview by gross and pay date, with no age", () => {
    expect(payslipCpfKey(6000, "2026-11-25")).toBe(
      "/api/payslips/cpf?grossSalary=6000&payDate=2026-11-25&currency=SGD",
    )
  })

  it("keys the list and one payslip by batch and pay date", () => {
    expect(payslipsKey).toBe("/api/payslips")
    expect(payslipKey("ps-1", "2026-11-25")).toBe(
      "/api/payslips/ps-1/2026-11-25",
    )
  })

  it("escapes a batch that is not URL-safe", () => {
    expect(payslipKey("a b", "2026-11-25")).toBe(
      "/api/payslips/a%20b/2026-11-25",
    )
  })

  it("posts a new payslip's request", async () => {
    await createPayslip(request)
    expect(fetchMock).toHaveBeenCalledWith("/api/payslips", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    })
  })

  it("puts an amend to the payslip's key", async () => {
    await updatePayslip("ps-1", "2026-11-25", request)
    expect(fetchMock).toHaveBeenCalledWith("/api/payslips/ps-1/2026-11-25", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    })
  })

  it("deletes the payslip by its key", async () => {
    await deletePayslip("ps-1", "2026-11-25")
    expect(fetchMock).toHaveBeenCalledWith("/api/payslips/ps-1/2026-11-25", {
      method: "DELETE",
    })
  })
})
