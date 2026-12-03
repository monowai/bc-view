import useSwr from "swr"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { definedContributionKey } from "@utils/api/client/independence"
import { payslipCpfKey } from "@utils/api/client/payslips"

/**
 * A single defined-contribution bucket (e.g. CPF OA / SA|RA / MA). `amount` is
 * the TOTAL employee + employer contribution allocated to that bucket.
 */
export interface DefinedContributionBucket {
  code: string
  amount: number
}

export interface DefinedContributionResponse {
  employeeContribution: number
  employerContribution: number
  employeeRate: number
  cappedSalary: number
  hasDefinedContribution: boolean
  // Per-bucket split of the total contribution. Empty when there is no
  // defined-contribution scheme (e.g. no CPF). Codes: "OA", "SA"|"RA", "MA".
  buckets?: DefinedContributionBucket[]
}

interface ContributionResult {
  data: DefinedContributionResponse | undefined
  isLoading: boolean
  error: Error | undefined
}

/**
 * A contribution fetched from `url`; nothing while `url` is null.
 * keepPreviousData: the salary is in the URL, so every keystroke is a new SWR
 * key. Without this, `data` blips to undefined between keys and any consumer
 * gating UI on it (e.g. the payslip pension box) unmounts/remounts on every
 * character — a visible flash. Hold the last result while the next loads;
 * values just update in place.
 */
function useContribution(url: string | null): ContributionResult {
  const { data, isLoading, error } = useSwr<DefinedContributionResponse>(
    url,
    url ? simpleFetcher(url) : null,
    { keepPreviousData: true },
  )
  return { data, isLoading, error }
}

/**
 * Fetches the auto-calculated defined contribution (e.g., CPF) for a given salary,
 * in [currency], and age. Only fetches when salary > 0 and age is defined.
 */
export function useDefinedContribution(
  salary: number,
  age: number | undefined,
  currency: string,
): ContributionResult {
  const shouldFetch = salary > 0 && age != null && age > 0
  return useContribution(
    shouldFetch
      ? definedContributionKey(salary, age as number, currency)
      : null,
  )
}

/**
 * svc-retire's CPF preview for a payslip of `grossSalary` paid on `payDate`.
 * The server takes the owner's age at the pay date and that year's rates;
 * no age is sent. Only fetches when gross > 0 and a pay date is set.
 */
export function usePayslipCpfPreview(
  grossSalary: number,
  payDate: string,
): ContributionResult {
  return useContribution(
    grossSalary > 0 && payDate ? payslipCpfKey(grossSalary, payDate) : null,
  )
}
