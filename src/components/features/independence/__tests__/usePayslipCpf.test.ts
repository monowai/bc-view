import { act, renderHook } from "@testing-library/react"
import { usePayslipCpf, UsePayslipCpfArgs } from "../usePayslipCpf"
import { makePayslip } from "@test-fixtures/beancounter"

const mockUseDc = jest.fn()
jest.mock("@components/features/independence/useDefinedContribution", () => ({
  usePayslipCpfPreview: (...args: unknown[]) => mockUseDc(...args),
}))

const dc = {
  employeeContribution: 999,
  employerContribution: 888,
  buckets: [
    { code: "OA", amount: 1 },
    { code: "SA", amount: 2 },
  ],
}
const recorded = makePayslip({
  cpfAssetId: "cpf-asset",
  employeeContribution: 1400,
  buckets: { OA: 1500, SA: 400 },
})
const args = (
  overrides: Partial<UsePayslipCpfArgs> = {},
): UsePayslipCpfArgs => ({
  modalOpen: true,
  payslip: recorded,
  planCpfAssetId: "cpf-asset",
  cpfApplies: true,
  payCurrency: "SGD",
  grossSalary: 7000,
  payDate: "2026-12-25",
  ...overrides,
})

describe("usePayslipCpf", () => {
  beforeEach(() => {
    mockUseDc.mockReset()
    mockUseDc.mockReturnValue({ data: dc })
  })

  it("previews from gross and pay date, with no age, only when CPF applies", () => {
    renderHook(() => usePayslipCpf(args({ cpfApplies: false })))
    expect(mockUseDc).toHaveBeenLastCalledWith(0, "2026-12-25")
    renderHook(() => usePayslipCpf(args()))
    expect(mockUseDc).toHaveBeenLastCalledWith(7000, "2026-12-25")
  })

  it("starts an amend from the recorded contribution and split", () => {
    const { result } = renderHook(() => usePayslipCpf(args()))
    expect(result.current.employeeContribution).toBe(1400)
    expect(result.current.buckets).toEqual([
      { code: "OA", amount: 1500 },
      { code: "SA", amount: 400 },
    ])
  })

  it("recomputes once a CPF input changes, and still takes overrides", () => {
    const { result } = renderHook(() => usePayslipCpf(args()))
    act(() => result.current.onCpfInputChanged())
    expect(result.current.employeeContribution).toBe(999)
    expect(result.current.buckets).toEqual(dc.buckets)

    act(() => {
      result.current.setEmployeeContribution(1000)
      result.current.setBucket("OA", 50)
    })
    expect(result.current.request).toEqual({
      cpfAssetId: "cpf-asset",
      employeeContribution: 1000,
      buckets: [
        { code: "OA", amount: 50 },
        { code: "SA", amount: 2 },
      ],
    })
  })

  it("gives the recorded CPF source until a CPF input changes", () => {
    const { result } = renderHook(() =>
      usePayslipCpf(args({ payslip: { ...recorded, cpfSource: "KEYED" } })),
    )
    expect(result.current.recordedSource).toBe("KEYED")
    act(() => result.current.onCpfInputChanged())
    expect(result.current.recordedSource).toBeUndefined()
  })

  it("gives no recorded CPF source once a CPF amount is keyed", () => {
    const keyed = (): UsePayslipCpfArgs =>
      args({ payslip: { ...recorded, cpfSource: "CALCULATED" } })
    const employee = renderHook(() => usePayslipCpf(keyed()))
    act(() => employee.result.current.setEmployeeContribution(1300))
    expect(employee.result.current.recordedSource).toBeUndefined()

    const bucket = renderHook(() => usePayslipCpf(keyed()))
    act(() => bucket.result.current.setBucket("OA", 1600))
    expect(bucket.result.current.recordedSource).toBeUndefined()
  })

  it("gives the recorded CPF source again when the modal reopens", () => {
    const { result, rerender } = renderHook(
      (p: UsePayslipCpfArgs) => usePayslipCpf(p),
      { initialProps: args({ payslip: { ...recorded, cpfSource: "KEYED" } }) },
    )
    act(() => result.current.setEmployeeContribution(1300))
    rerender(
      args({ modalOpen: false, payslip: { ...recorded, cpfSource: "KEYED" } }),
    )
    rerender(args({ payslip: { ...recorded, cpfSource: "KEYED" } }))
    expect(result.current.recordedSource).toBe("KEYED")
  })

  it("gives no recorded CPF source for a new payslip", () => {
    const { result } = renderHook(() =>
      usePayslipCpf(args({ payslip: undefined })),
    )
    expect(result.current.recordedSource).toBeUndefined()
  })

  it("ignores CPF input changes on a new payslip, keeping its overrides", () => {
    const { result } = renderHook(() =>
      usePayslipCpf(args({ payslip: undefined })),
    )
    act(() => result.current.setBucket("OA", 50))
    act(() => result.current.onCpfInputChanged())
    expect(result.current.buckets[0]).toEqual({ code: "OA", amount: 50 })
  })

  it("restores the recorded CPF when the modal reopens", () => {
    const { result, rerender } = renderHook(
      (p: UsePayslipCpfArgs) => usePayslipCpf(p),
      { initialProps: args() },
    )
    act(() => result.current.onCpfInputChanged())
    rerender(args({ modalOpen: false }))
    rerender(args({ modalOpen: true }))
    expect(result.current.employeeContribution).toBe(1400)
  })
})
