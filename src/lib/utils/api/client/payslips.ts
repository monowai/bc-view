/**
 * Browser-side calls for payslips (`/api/payslips`, svc-data): recorded
 * payslips, keyed by batch and pay date, and the signed-in user's recurring
 * payslip. svc-data builds every payslip's legs from the request.
 *
 * The keys double as SWR cache keys: keep them byte-identical.
 */
import { jsonInit } from "@utils/api/client/request"
import type { PayslipRequest } from "types/beancounter"

export const payslipsKey = "/api/payslips"

/** One recorded payslip. */
export const payslipKey = (batch: string, payDate: string): string =>
  `${payslipsKey}/${encodeURIComponent(batch)}/${encodeURIComponent(payDate)}`

/** Records a payslip; svc-data posts its legs on `tradeDate`. */
export function createPayslip(request: PayslipRequest): Promise<Response> {
  return fetch(payslipsKey, jsonInit("POST", request))
}

/** Replaces every leg of a recorded payslip. */
export function updatePayslip(
  batch: string,
  payDate: string,
  request: PayslipRequest,
): Promise<Response> {
  return fetch(payslipKey(batch, payDate), jsonInit("PUT", request))
}

/** Deletes a recorded payslip and all its legs. */
export function deletePayslip(
  batch: string,
  payDate: string,
): Promise<Response> {
  return fetch(payslipKey(batch, payDate), { method: "DELETE" })
}

export const recurringPayslipKey = "/api/payslips/recurring"

export interface RecurringPayslip {
  id: string
  portfolioId: string
  cashAssetId: string
  grossSalary: number
  tax: number
  dayOfMonth: number
  nextPayDate: string
}

export interface RecurringPayslipResponse {
  data: RecurringPayslip | null
}

/**
 * Schedules the next payslip on `nextPayDate`, which falls on `dayOfMonth` or
 * the month's last day when the month is shorter.
 */
export interface RecurringPayslipRequest {
  portfolioId: string
  cashAssetId: string
  grossSalary: number
  tax: number
  dayOfMonth: number
  nextPayDate: string
}

export function saveRecurringPayslip(
  request: RecurringPayslipRequest,
): Promise<Response> {
  return fetch(recurringPayslipKey, jsonInit("PUT", request))
}

export function stopRecurringPayslip(): Promise<Response> {
  return fetch(recurringPayslipKey, { method: "DELETE" })
}
