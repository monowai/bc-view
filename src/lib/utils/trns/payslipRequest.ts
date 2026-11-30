import type { DefinedContributionBucket } from "@components/features/independence/useDefinedContribution"
import type { PayslipRequest } from "types/beancounter"
import { roundMoney } from "@lib/money"

export interface BuildPayslipRequestInput {
  portfolioId: string
  tradeDate: string
  /** Gross salary paid into the cash asset (positive). */
  grossSalary: number
  /** Optional tax withheld (positive; 0 or undefined = none). */
  tax?: number
  /** Cash asset the salary is paid into and deductions come out of. */
  cashAssetId: string
  /** CPF / pension asset to credit; absent when the payslip carries no CPF. */
  cpfAssetId?: string
  /**
   * Employee-only contribution that comes out of cash. The employer portion
   * is on top and never debits cash.
   */
  employeeContribution?: number
  /** Per-bucket CPF allocation (employee plus employer). */
  buckets?: DefinedContributionBucket[]
}

const bucketsByCode = (
  buckets: DefinedContributionBucket[],
): Record<string, number> =>
  buckets.reduce<Record<string, number>>((acc, b) => {
    if (b.code) acc[b.code] = roundMoney(b.amount || 0)
    return acc
  }, {})

/**
 * The request svc-data builds a payslip's legs from (salary, employee CPF,
 * tax, CPF credit). CPF travels only with a CPF asset and at least one
 * bucket; without them the payslip is salary and tax alone.
 */
export function buildPayslipRequest(
  input: BuildPayslipRequestInput,
): PayslipRequest {
  const hasCpf =
    !!input.cpfAssetId && !!input.buckets && input.buckets.length > 0
  return {
    portfolioId: input.portfolioId,
    cashAssetId: input.cashAssetId,
    tradeDate: input.tradeDate,
    grossSalary: roundMoney(input.grossSalary),
    tax: roundMoney(input.tax ?? 0),
    cpfAssetId: hasCpf ? (input.cpfAssetId ?? null) : null,
    employeeContribution: hasCpf
      ? roundMoney(input.employeeContribution ?? 0)
      : 0,
    buckets: hasCpf ? bucketsByCode(input.buckets ?? []) : {},
  }
}
