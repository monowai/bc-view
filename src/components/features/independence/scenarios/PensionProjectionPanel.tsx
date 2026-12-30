import React from "react"
import useSWR from "swr"
import { simpleFetcher } from "@utils/api/fetchHelper"
import {
  cpfBalanceSeriesUrl,
  cpfPolicyBalanceSeriesUrl,
} from "@utils/api/client/independence"
import { usePolicyAssumptions } from "@components/features/independence/usePolicyAssumptions"

/**
 * Year-by-year balance projection body for a pension asset. Extracted
 * from PensionProjectionModal so the same view can render inline as a
 * tab in EditAccountDialog as well as inside the scenario modal.
 */

interface CpfYearlyBalance {
  age: number
  oa: number
  sa: number
  ma: number
  ra: number
  annualContribution: number
}

interface PolicyYearlyBalance {
  age: number
  balance: number
  annualContribution: number
}

export interface PensionProjectionPanelProps {
  policyType?: string
  cpfLifePlan?: string
  payoutAge?: number
  expectedReturnRate?: number
  monthlyContribution?: number
  /** Snapshot date for the starting balance — used in the stale-balance banner. */
  updatedDate?: string
  /** CPF only: starting OA / SA / MA / RA balances. */
  subAccounts?: { code: string; balance: number }[]
  currency: string
  currentAge: number
  scenarioMonthlySalary?: number
  scenarioAnnualOverride?: number
}

export default function PensionProjectionPanel({
  policyType,
  cpfLifePlan,
  payoutAge: payoutAgeProp,
  expectedReturnRate,
  monthlyContribution,
  updatedDate,
  subAccounts,
  currency,
  currentAge,
  scenarioMonthlySalary,
  scenarioAnnualOverride,
}: PensionProjectionPanelProps): React.ReactElement {
  const isCpf = policyType === "CPF"
  const payoutAge = payoutAgeProp ?? 65

  const subBalanceFor = (code: string): number =>
    subAccounts?.find((s) => s.code === code)?.balance ?? 0

  const cpfKey = isCpf
    ? `${cpfBalanceSeriesUrl}?currentAge=${currentAge}` +
      `&payoutAge=${payoutAge}` +
      `&oa=${subBalanceFor("OA")}&sa=${subBalanceFor("SA")}` +
      `&ma=${subBalanceFor("MA")}&ra=${subBalanceFor("RA")}` +
      // Use `!== undefined` so an explicit 0 (e.g. "no salary this phase",
      // "clear the override") is forwarded instead of falling through to
      // the salary-derived default — the truthy check loses that signal.
      (scenarioMonthlySalary !== undefined
        ? `&monthlySalary=${scenarioMonthlySalary}`
        : "") +
      (scenarioAnnualOverride !== undefined
        ? `&annualContributionOverride=${scenarioAnnualOverride}`
        : "") +
      (cpfLifePlan ? `&cpfLifePlan=${cpfLifePlan}` : "") +
      // Balances and pay are in the asset's currency; svc-retire restates
      // CPF's SGD limits in it.
      `&currency=${encodeURIComponent(currency)}`
    : null

  // Same semantics as the query-string above: an explicit 0 override means
  // "this phase contributes nothing" — only fall through to the asset
  // default when the override isn't supplied at all.
  const policyMonthly =
    scenarioAnnualOverride !== undefined
      ? scenarioAnnualOverride / 12
      : (monthlyContribution ?? 0)
  // Premiums rise and stop as in the user's plan, so the two agree.
  const assumptions = usePolicyAssumptions()
  const policyKey =
    !isCpf && assumptions
      ? `${cpfPolicyBalanceSeriesUrl}?currentAge=${currentAge}` +
        `&payoutAge=${payoutAge}` +
        `&startingBalance=${subBalanceFor("BALANCE") || 0}` +
        `&monthlyContribution=${policyMonthly}` +
        `&expectedReturnRate=${expectedReturnRate ?? 0}` +
        (assumptions.inflationRate !== undefined
          ? `&inflationRate=${assumptions.inflationRate}`
          : "") +
        (assumptions.retirementAge !== undefined
          ? `&retirementAge=${assumptions.retirementAge}`
          : "")
      : null

  const { data: cpfData } = useSWR<
    { data: CpfYearlyBalance[] } | CpfYearlyBalance[]
  >(cpfKey, cpfKey ? simpleFetcher(cpfKey) : null)
  const { data: policyData } = useSWR<
    { data: PolicyYearlyBalance[] } | PolicyYearlyBalance[]
  >(policyKey, policyKey ? simpleFetcher(policyKey) : null)

  // Endpoints return arrays directly, but SWR-via-proxy may wrap in { data }.
  const cpfSeries: CpfYearlyBalance[] = Array.isArray(cpfData)
    ? cpfData
    : (cpfData?.data ?? [])
  const policySeries: PolicyYearlyBalance[] = Array.isArray(policyData)
    ? policyData
    : (policyData?.data ?? [])

  const fmt = (n: number): string =>
    `${currency} ${Math.round(n).toLocaleString()}`

  return (
    <div>
      <div
        role="alert"
        className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-2 mb-3"
      >
        Starting balance is the figure you entered when the asset was last
        edited
        {updatedDate ? ` (${updatedDate})` : ""}. There&rsquo;s currently no
        in-app way to refresh it, so the projection grows from that snapshot —
        actual balances may already be higher.
      </div>

      {isCpf ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500 border-b">
              <th className="py-1">Age</th>
              <th className="py-1 text-right">OA</th>
              <th className="py-1 text-right">SA</th>
              <th className="py-1 text-right">MA</th>
              <th className="py-1 text-right">RA</th>
              <th className="py-1 text-right">Contribution</th>
            </tr>
          </thead>
          <tbody>
            {cpfSeries.map((row) => (
              <tr key={row.age} className="border-b last:border-b-0">
                <td className="py-1">{row.age}</td>
                <td className="py-1 text-right">{fmt(row.oa)}</td>
                <td className="py-1 text-right">{fmt(row.sa)}</td>
                <td className="py-1 text-right">{fmt(row.ma)}</td>
                <td className="py-1 text-right">{fmt(row.ra)}</td>
                <td className="py-1 text-right text-gray-500">
                  {row.annualContribution > 0
                    ? fmt(row.annualContribution)
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500 border-b">
              <th className="py-1">Age</th>
              <th className="py-1 text-right">Balance</th>
              <th className="py-1 text-right">Contribution</th>
            </tr>
          </thead>
          <tbody>
            {policySeries.map((row) => (
              <tr key={row.age} className="border-b last:border-b-0">
                <td className="py-1">{row.age}</td>
                <td className="py-1 text-right">{fmt(row.balance)}</td>
                <td className="py-1 text-right text-gray-500">
                  {row.annualContribution > 0
                    ? fmt(row.annualContribution)
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
