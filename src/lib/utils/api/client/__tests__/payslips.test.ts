import {
  createPayslip,
  deletePayslip,
  payslipCpfKey,
  payslipKey,
  payslipsKey,
  settlePayslip,
  updatePayslip,
} from "@utils/api/client/payslips"
import { ApiError } from "@utils/api/client/request"
import { makePayslip } from "@test-fixtures/payslip"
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
  describe("settlePayslip", () => {
    it("posts to the payslip's settle path and returns the settled payslip", async () => {
      const settled = makePayslip({ batch: "rp 1", status: "SETTLED" })
      fetchMock.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: settled }),
      })

      await expect(settlePayslip("rp 1", "2026-11-25")).resolves.toEqual({
        data: settled,
      })
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/payslips/rp%201/2026-11-25/settle",
        { method: "POST" },
      )
    })

    it("throws the server's message and status when the settle is refused", async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 404,
        json: () => Promise.resolve({ message: "Payslip not found" }),
      })

      const failure = await settlePayslip("rp-1", "2026-11-25").catch(
        (e: unknown) => e,
      )
      expect(failure).toBeInstanceOf(ApiError)
      expect(failure).toMatchObject({
        status: 404,
        message: "Payslip not found",
      })
    })

    it("says so in its own words when the server gives no reason", async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 502,
        json: () => Promise.reject(new Error("not json")),
      })

      await expect(settlePayslip("rp-1", "2026-11-25")).rejects.toThrow(
        "Could not accept the payslip.",
      )
    })
  })
})
