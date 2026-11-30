import { payslipRef } from "./payslipRef"

describe("payslipRef", () => {
  it("names the payslip a leg belongs to: its batch and pay date", () => {
    expect(
      payslipRef({
        callerRef: {
          provider: "PAYSLIP",
          batch: "rp-1",
          callerId: "2026-11-25-3",
        },
      }),
    ).toEqual({ batch: "rp-1", payDate: "2026-11-25" })
  })

  it("is null for any other transaction", () => {
    expect(
      payslipRef({
        callerRef: { provider: "BC", batch: "rp-1", callerId: "2026-11-25-1" },
      }),
    ).toBeNull()
    expect(
      payslipRef({
        callerRef: { provider: "SPEND", batch: "2026-11", callerId: "x" },
      }),
    ).toBeNull()
    expect(payslipRef({ callerRef: null })).toBeNull()
  })

  it("is null when the caller id carries no pay date", () => {
    expect(
      payslipRef({
        callerRef: { provider: "PAYSLIP", batch: "rp-1", callerId: "abc-1" },
      }),
    ).toBeNull()
    expect(
      payslipRef({
        callerRef: { provider: "PAYSLIP", batch: "", callerId: "2026-11-25-1" },
      }),
    ).toBeNull()
  })
})
