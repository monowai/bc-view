/**
 * One recorded payslip, derived by svc-data from its stored legs (salary
 * INCOME, employee CPF and tax DEDUCTIONs, CPF ADD). Keyed by
 * (`batch`, `payDate`); `payDate` is an identifier and does not move when an
 * amend changes `tradeDate`. Amounts are in `currency`, the cash asset's.
 */
export interface Payslip {
  batch: string
  /** yyyy-MM-dd */
  payDate: string
  portfolioId: string
  portfolioCode: string
  /** yyyy-MM-dd the legs post on. */
  tradeDate: string
  cashAssetId: string
  cashAssetName: string
  currency: string
  grossSalary: number
  tax: number
  employeeContribution: number
  cpfAssetId: string | null
  /** Employee plus employer: the sum of `buckets`. */
  cpfContribution: number
  buckets: Record<string, number>
  /** What hit cash: gross less employee contribution and tax. */
  netPay: number
  trnIds: string[]
}

/**
 * Body of POST /payslips and PUT /payslips/{batch}/{payDate}, sent to
 * svc-retire. svc-retire sets the CPF from the gross, the pay date and the
 * owner's date of birth, then svc-data builds the legs. `employeeContribution`
 * and `buckets` are optional overrides of that calculation; `buckets`
 * replaces the whole split.
 */
export interface PayslipRequest {
  portfolioId: string
  cashAssetId: string
  /** yyyy-MM-dd */
  tradeDate: string
  grossSalary: number
  tax: number
  cpfAssetId: string | null
  employeeContribution?: number
  buckets?: Record<string, number>
}

/** Where a recorded payslip's CPF came from. */
export type CpfSource = "CALCULATED" | "ENTERED" | "NONE"

/** svc-retire's answer to a payslip save. */
export interface ManualPayslipResponse {
  data: Payslip
  cpfSource: CpfSource
}

export interface PayslipsResponse {
  data: Payslip[]
}

export interface PayslipResponse {
  data: Payslip
}

/** The deleted transaction ids. */
export interface PayslipDeleteResponse {
  data: string[]
}
