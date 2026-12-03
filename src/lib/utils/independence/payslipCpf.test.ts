import { payslipCpf, PayslipCpfInput } from "./payslipCpf"

const computed = {
  employeeContribution: 999,
  buckets: [
    { code: "OA", amount: 1 },
    { code: "SA", amount: 2 },
  ],
}
const recorded = {
  cpfAssetId: "cpf-recorded",
  employeeContribution: 1400,
  buckets: { OA: 1500, SA: 400 },
  currency: "SGD",
}
const base: PayslipCpfInput = {
  planCpfAssetId: "cpf-plan",
  cpfApplies: true,
  payCurrency: "SGD",
  computed,
  employeeOverride: "",
  bucketOverrides: {},
}

describe("payslipCpf", () => {
  describe("a new payslip", () => {
    it("shows the server's preview and sends only the CPF asset, for the server to calculate", () => {
      const cpf = payslipCpf(base)
      expect(cpf.showPension).toBe(true)
      expect(cpf.employeeContribution).toBe(999)
      expect(cpf.buckets).toEqual(computed.buckets)
      expect(cpf.request).toEqual({ cpfAssetId: "cpf-plan" })
    })

    it("sends the user's overrides, the buckets as the whole split shown", () => {
      const cpf = payslipCpf({
        ...base,
        employeeOverride: "1000",
        bucketOverrides: { OA: "50", SA: "" },
      })
      expect(cpf.employeeContribution).toBe(1000)
      expect(cpf.buckets).toEqual([
        { code: "OA", amount: 50 },
        { code: "SA", amount: 2 },
      ])
      expect(cpf.request).toEqual({
        cpfAssetId: "cpf-plan",
        employeeContribution: 1000,
        buckets: cpf.buckets,
      })
    })

    it("sends an entered employee contribution alone, leaving the split to the server", () => {
      const cpf = payslipCpf({ ...base, employeeOverride: "1000" })
      expect(cpf.request).toEqual({
        cpfAssetId: "cpf-plan",
        employeeContribution: 1000,
      })
    })

    it("sends no split when the typed bucket is not one shown", () => {
      const cpf = payslipCpf({ ...base, bucketOverrides: { RA: "75" } })
      expect(cpf.buckets).toEqual(computed.buckets)
      expect(cpf.request).toEqual({ cpfAssetId: "cpf-plan" })
    })

    it("sends the CPF asset before the preview arrives: the server calculates on save", () => {
      const cpf = payslipCpf({ ...base, computed: undefined })
      expect(cpf.showPension).toBe(true)
      expect(cpf.buckets).toEqual([])
      expect(cpf.request).toEqual({ cpfAssetId: "cpf-plan" })
    })

    it("carries no CPF when CPF does not apply", () => {
      const cpf = payslipCpf({ ...base, cpfApplies: false })
      expect(cpf.showPension).toBe(false)
      expect(cpf.request).toEqual({})
    })
  })

  describe("an amend with recorded CPF", () => {
    it("keeps the recorded split and CPF asset rather than the computed ones", () => {
      const cpf = payslipCpf({ ...base, recorded, employeeOverride: "1400" })
      expect(cpf.buckets).toEqual([
        { code: "OA", amount: 1500 },
        { code: "SA", amount: 400 },
      ])
      expect(cpf.request).toEqual({
        cpfAssetId: "cpf-recorded",
        employeeContribution: 1400,
        buckets: cpf.buckets,
      })
    })

    it("keeps the recorded CPF while the plan and account lists load", () => {
      const cpf = payslipCpf({
        ...base,
        recorded,
        cpfApplies: false,
        payCurrency: undefined,
        computed: undefined,
        employeeOverride: "1400",
      })
      expect(cpf.showPension).toBe(true)
      expect(cpf.request.cpfAssetId).toBe("cpf-recorded")
    })

    it("sends the recorded employee contribution when nothing overrides it", () => {
      const cpf = payslipCpf({ ...base, recorded, computed: undefined })
      expect(cpf.employeeContribution).toBe(1400)
      expect(cpf.request.employeeContribution).toBe(1400)
    })

    it("drops CPF when pay moves to a non-SGD account", () => {
      const cpf = payslipCpf({
        ...base,
        recorded,
        cpfApplies: false,
        payCurrency: "USD",
      })
      expect(cpf.showPension).toBe(false)
      expect(cpf.request).toEqual({})
    })
  })
})
