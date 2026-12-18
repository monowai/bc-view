import { Payslip } from "types/beancounter"

/**
 * A manual, so settled, SGD payslip with CPF, shaped like svc-data's Payslip. Override
 * what the test is about.
 */
export function makePayslip(overrides: Partial<Payslip> = {}): Payslip {
  return {
    batch: "ps-1",
    payDate: "2026-11-25",
    portfolioId: "pf-1",
    portfolioCode: "MAIN",
    tradeDate: "2026-11-25",
    cashAssetId: "cash-sgd",
    cashAssetName: "SGD Cash",
    currency: "SGD",
    grossSalary: 6000,
    tax: 500,
    employeeContribution: 1200,
    cpfAssetId: "cpf-asset",
    cpfContribution: 2220,
    buckets: { OA: 1380, SA: 360, MA: 480 },
    netPay: 4300,
    trnIds: ["t1", "t2", "t3", "t4"],
    cpfSource: "CALCULATED",
    status: "SETTLED",
    ...overrides,
  }
}
