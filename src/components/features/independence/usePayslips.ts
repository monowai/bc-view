import useSwr from "swr"
import type {
  Payslip,
  PayslipResponse,
  PayslipsResponse,
} from "types/beancounter"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { payslipKey, payslipsKey } from "@utils/api/client/payslips"

/** Every recorded payslip the user can view, newest first (svc-data's order). */
export function usePayslips(): {
  payslips: Payslip[]
  isLoading: boolean
  error: unknown
} {
  const { data, error, isLoading } = useSwr<PayslipsResponse>(
    payslipsKey,
    simpleFetcher(payslipsKey),
  )
  return {
    payslips: data?.data ?? [],
    isLoading: Boolean(isLoading),
    error,
  }
}

/** One recorded payslip, by its batch and pay date. */
export function usePayslip(
  batch: string,
  payDate: string,
): { payslip: Payslip | undefined; isLoading: boolean; error: unknown } {
  const key = payslipKey(batch, payDate)
  const { data, error, isLoading } = useSwr<PayslipResponse>(
    key,
    simpleFetcher(key),
  )
  return { payslip: data?.data, isLoading: Boolean(isLoading), error }
}
