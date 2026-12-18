/**
 * Browser-side calls for payslips (`/api/payslips`): recorded payslips, keyed
 * by batch and pay date, and the signed-in user's recurring payslip. Saves go
 * to svc-retire, which sets the CPF, then svc-data builds the legs.
 *
 * The keys double as SWR cache keys: keep them byte-identical.
 */
import {
  ApiError,
  jsonInit,
  readServerMessage,
} from "@utils/api/client/request"
import type { PayslipRequest, PayslipResponse } from "types/beancounter"
import { CPF_CURRENCY } from "@utils/independence/cpf"

export const payslipsKey = "/api/payslips"

/** One recorded payslip. */
export const payslipKey = (batch: string, payDate: string): string =>
  `${payslipsKey}/${encodeURIComponent(batch)}/${encodeURIComponent(payDate)}`

/**
 * svc-retire's CPF preview for `grossSalary` paid on `payDate`: the owner's
 * age at that date, with that year's rates.
 */
export const payslipCpfKey = (grossSalary: number, payDate: string): string =>
  `${payslipsKey}/cpf?${new URLSearchParams({
    grossSalary: String(grossSalary),
    payDate,
    currency: CPF_CURRENCY,
  })}`

/** Records a payslip; svc-retire sets its CPF and it posts on `tradeDate`. */
export function createPayslip(request: PayslipRequest): Promise<Response> {
  return fetch(payslipsKey, jsonInit("POST", request))
}

/** Replaces every leg of a recorded payslip; svc-retire sets its CPF again. */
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

/** Said when a payslip could not be accepted and no reason was given. */
export const SETTLE_PAYSLIP_FAILED = "Could not accept the payslip."

/**
 * Accepts a payslip recorded for the owner: every leg settles and counts in
 * their totals. Settling a settled payslip changes nothing. Throws an
 * {@link ApiError} with the server's reason when it is refused.
 */
export async function settlePayslip(
  batch: string,
  payDate: string,
): Promise<PayslipResponse> {
  const response = await fetch(`${payslipKey(batch, payDate)}/settle`, {
    method: "POST",
  })
  if (!response.ok)
    throw new ApiError(
      response.status,
      (await readServerMessage(response)) || SETTLE_PAYSLIP_FAILED,
    )
  return (await response.json()) as PayslipResponse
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
 * Repeats the payslip on `dayOfMonth`, or the month's last day when the month
 * is shorter. svc-data sets its next pay date: the first from today without a
 * payslip.
 */
export interface RecurringPayslipRequest {
  portfolioId: string
  cashAssetId: string
  grossSalary: number
  tax: number
  dayOfMonth: number
}

export function saveRecurringPayslip(
  request: RecurringPayslipRequest,
): Promise<Response> {
  return fetch(recurringPayslipKey, jsonInit("PUT", request))
}

export function stopRecurringPayslip(): Promise<Response> {
  return fetch(recurringPayslipKey, { method: "DELETE" })
}
