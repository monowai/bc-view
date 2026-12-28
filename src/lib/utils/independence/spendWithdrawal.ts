import { payslipRef } from "@lib/independence/payslipRef"
import type { CallerRef } from "types/beancounter"

/** svc-retire's caller-ref provider on a month's spend withdrawal (batch = `YYYY-MM`). */
export const SPEND_PROVIDER = "SPEND"

/** svc-data's caller-ref provider on what a bank statement keeps in its account (batch = svc-retire's statement id). */
const STATEMENT_PROVIDER = "STATEMENT"

/**
 * The bank statement a transaction is the closing balance or the expenses of, else null. Editing one
 * opens that statement, since recording it rewrites both.
 */
export function statementEntryId(trn: {
  callerRef: CallerRef | null
}): string | null {
  const ref = trn.callerRef
  return ref?.provider === STATEMENT_PROVIDER ? ref.batch : null
}

/** Whether a transaction goes only with the payslip or bank statement it is an entry of. */
export const deletedAtSource = (
  trn: Parameters<typeof payslipRef>[0],
): boolean => Boolean(payslipRef(trn) ?? statementEntryId(trn))

const MONTH = /^\d{4}-\d{2}$/

/**
 * The month a transaction withdraws spend for, or null when it is not a spend
 * withdrawal. Editing one opens the spend log for that month, since svc-retire
 * owns the transaction and rewrites it on every save.
 */
export function spendWithdrawalMonth(trn: {
  callerRef: CallerRef | null
}): string | null {
  const ref = trn.callerRef
  return ref?.provider === SPEND_PROVIDER && MONTH.test(ref.batch)
    ? ref.batch
    : null
}
