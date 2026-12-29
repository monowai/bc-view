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
  /** How the CPF was set, as svc-data stored it; NONE without CPF. */
  cpfSource: CpfSource
  /** PROPOSED until the owner accepts it; a payslip they entered is SETTLED. */
  status: PayslipStatus
}

/**
 * A payslip recorded on its schedule is PROPOSED, and out of every total,
 * until its owner settles it.
 */
export type PayslipStatus = "PROPOSED" | "SETTLED"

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

/**
 * How a recorded payslip's CPF was set: calculated by svc-retire, keyed by
 * the user, or NONE when the payslip carries no CPF.
 */
export type CpfSource = "CALCULATED" | "KEYED" | "NONE"

export interface PayslipsResponse {
  data: Payslip[]
}

export interface PayslipResponse {
  data: Payslip
  /** What an amend or a settle did to the owner's cash that they should check. */
  warnings?: string[]
}

/** The deleted transaction ids. */
export interface PayslipDeleteResponse {
  data: string[]
}
