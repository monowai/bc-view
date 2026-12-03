import { buildPayslipRequest } from "@lib/trns/payslipRequest"

const base = {
  portfolioId: "pf-1",
  tradeDate: "2026-06-17",
  cashAssetId: "cash-sgd",
}

describe("buildPayslipRequest", () => {
  describe("with CPF", () => {
    const request = buildPayslipRequest({
      ...base,
      grossSalary: 6000,
      tax: 500,
      cpfAssetId: "cpf-asset",
      employeeContribution: 1200,
      buckets: [
        { code: "OA", amount: 1380 },
        { code: "SA", amount: 360 },
        { code: "MA", amount: 660 },
      ],
    })

    it("carries the portfolio, pay account, date, gross and tax", () => {
      expect(request).toMatchObject({
        portfolioId: "pf-1",
        cashAssetId: "cash-sgd",
        tradeDate: "2026-06-17",
        grossSalary: 6000,
        tax: 500,
      })
    })

    it("carries the CPF asset, employee contribution and buckets by code", () => {
      expect(request.cpfAssetId).toBe("cpf-asset")
      expect(request.employeeContribution).toBe(1200)
      expect(request.buckets).toEqual({ OA: 1380, SA: 360, MA: 660 })
    })

    it("supports the RA bucket code (post-retirement)", () => {
      const ra = buildPayslipRequest({
        ...base,
        grossSalary: 5000,
        cpfAssetId: "cpf-asset",
        employeeContribution: 1000,
        buckets: [
          { code: "RA", amount: 1500 },
          { code: "MA", amount: 500 },
        ],
      })
      expect(ra.buckets).toEqual({ RA: 1500, MA: 500 })
    })

    it("rounds .005 amounts half-up to cents (float-safe)", () => {
      const rounded = buildPayslipRequest({
        ...base,
        grossSalary: 100.005,
        tax: 2.005,
        cpfAssetId: "cpf-asset",
        employeeContribution: 1.005,
        buckets: [{ code: "OA", amount: 1.005 }],
      })
      expect(rounded.grossSalary).toBe(100.01)
      expect(rounded.tax).toBe(2.01)
      expect(rounded.employeeContribution).toBe(1.01)
      expect(rounded.buckets).toEqual({ OA: 1.01 })
    })
  })

  describe("a CPF asset without overrides", () => {
    it("sends the CPF asset alone, for svc-retire to calculate", () => {
      const request = buildPayslipRequest({
        ...base,
        grossSalary: 4000,
        cpfAssetId: "cpf-asset",
      })
      expect(request).toEqual({
        ...base,
        grossSalary: 4000,
        tax: 0,
        cpfAssetId: "cpf-asset",
      })
    })

    it("sends an employee override without buckets when none are entered", () => {
      const request = buildPayslipRequest({
        ...base,
        grossSalary: 4000,
        cpfAssetId: "cpf-asset",
        employeeContribution: 1000,
        buckets: [],
      })
      expect(request.cpfAssetId).toBe("cpf-asset")
      expect(request.employeeContribution).toBe(1000)
      expect(request).not.toHaveProperty("buckets")
    })
  })

  describe("without CPF", () => {
    it("sends no CPF asset and no overrides", () => {
      const request = buildPayslipRequest({
        ...base,
        grossSalary: 4000,
        employeeContribution: 1000,
        buckets: [{ code: "OA", amount: 1 }],
      })
      expect(request).toEqual({
        ...base,
        grossSalary: 4000,
        tax: 0,
        cpfAssetId: null,
      })
    })
  })
})
