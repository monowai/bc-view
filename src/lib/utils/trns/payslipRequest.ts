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
   * Entered employee-only contribution, overriding svc-retire's. The
   * employer portion is on top and never debits cash.
   */
  employeeContribution?: number
  /** Entered CPF split (employee plus employer), replacing svc-retire's. */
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
 * The payslip request. svc-retire sets the CPF from the gross and pay date;
 * the entered amounts travel only with a CPF asset, as overrides. Without one
 * the payslip is salary and tax alone.
 */
export function buildPayslipRequest(
  input: BuildPayslipRequestInput,
): PayslipRequest {
  const request: PayslipRequest = {
    portfolioId: input.portfolioId,
    cashAssetId: input.cashAssetId,
    tradeDate: input.tradeDate,
    grossSalary: roundMoney(input.grossSalary),
    tax: roundMoney(input.tax ?? 0),
    cpfAssetId: input.cpfAssetId ?? null,
  }
  if (!input.cpfAssetId) return request
  if (input.employeeContribution != null)
    request.employeeContribution = roundMoney(input.employeeContribution)
  if (input.buckets && input.buckets.length > 0)
    request.buckets = bucketsByCode(input.buckets)
  return request
}
