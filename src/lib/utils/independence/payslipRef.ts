import type { CallerRef } from "types/beancounter"

/** svc-data's caller-ref provider on every leg of a payslip. */
export const PAYSLIP_PROVIDER = "PAYSLIP"

/** The pay date that prefixes a payslip leg's caller id (`yyyy-MM-dd-<leg>`). */
const PAY_DATE = /^(\d{4}-\d{2}-\d{2})-/

/** Identifies one payslip: its batch and the pay date it was recorded for. */
export interface PayslipRef {
  batch: string
  payDate: string
}

/**
 * The payslip a transaction is a leg of, or null when it is not a payslip
 * leg. svc-data owns the legs and refuses direct edits, so editing one opens
 * the payslip instead.
 */
export function payslipRef(trn: {
  callerRef: CallerRef | null
}): PayslipRef | null {
  const ref = trn.callerRef
  if (ref?.provider !== PAYSLIP_PROVIDER || !ref.batch) return null
  const payDate = PAY_DATE.exec(ref.callerId)?.[1]
  return payDate ? { batch: ref.batch, payDate } : null
}
