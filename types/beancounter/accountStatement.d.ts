import type { Payslip } from "./payslip"

/** A bank statement's lines against a cash account (svc-data /cash/statements). */

export interface ShownStatementLine {
  /** The caller's own, unique in the statement. */
  id: string
  /** `YYYY-MM-DD` */
  date: string
  /** Never negative: [credit] says which way. */
  amount: number
  /** Money into the account. */
  credit: boolean
  /** Pay, which may be a waiting payslip whose net was estimated. */
  salary: boolean
}

export interface AccountStatementPreviewRequest {
  portfolioId: string
  cashAssetId: string
  currency: string
  lines: ShownStatementLine[]
  closingBalance?: number
  closingDate?: string
  /** The uploads whose posted lines the statement's balance is to replace: matched as if they were gone. */
  replacedUploadIds?: string[]
}

/**
 * What recording a line would do. NEW: post it. SETTLES: settle the one entry it is.
 * RECORDED: nothing, the account holds it. CHOOSE: the user says which entry it is.
 * CHECK: pay near a waiting payslip of another net, to be corrected first.
 */
export type LineMatch = "NEW" | "SETTLES" | "RECORDED" | "CHOOSE" | "CHECK"

/** An entry of the account a line may be: a payslip's net pay, or a transaction. */
export interface LineCandidate {
  payslip?: Pick<Payslip, "batch" | "payDate"> | null
  trnId?: string | null
  date: string
  /** Never negative: it moves the way the line does. */
  amount: number
  settled: boolean
  description?: string | null
}

export interface LinePreview {
  id: string
  match: LineMatch
  /** Empty only for NEW; one for SETTLES and RECORDED, the entry the line is. */
  candidates: LineCandidate[]
}

export interface AccountStatementPreview {
  lines: LinePreview[]
  balance: {
    recorded: number
    /** [recorded] once every line not yet recorded is. */
    after: number
    closing: number | null
    /** What is missing to reach [closing]; null when none is printed. */
    gap: number | null
  }
}

export interface ConfirmedStatementLine {
  id: string
  date: string
  amount: number
  credit: boolean
  description: string
  payslip?: Pick<Payslip, "batch" | "payDate">
  trnId?: string
}

export interface AccountStatementCommitRequest {
  portfolioId: string
  cashAssetId: string
  currency: string
  /** One read of a statement: svc-data records it once. */
  uploadId: string
  lines: ConfirmedStatementLine[]
  /** Posted on [closingDate], only when the user asked for it. */
  adjustment?: number
  closingDate?: string
}
