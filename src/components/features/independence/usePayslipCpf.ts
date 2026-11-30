import { useState } from "react"
import type { Payslip } from "types/beancounter"
import {
  DefinedContributionResponse,
  useDefinedContribution,
} from "@components/features/independence/useDefinedContribution"
import { PayslipCpf, payslipCpf } from "@lib/independence/payslipCpf"
import { CPF_CURRENCY } from "@utils/independence/cpf"

export interface UsePayslipCpfArgs {
  modalOpen: boolean
  /** The payslip being amended; undefined when recording a new one. */
  payslip?: Payslip
  planCpfAssetId?: string
  cpfApplies: boolean
  payCurrency?: string
  grossSalary: number
  currentAge?: number
}

const recordedEmployee = (payslip?: Payslip): string =>
  payslip?.cpfAssetId ? String(payslip.employeeContribution) : ""

const recordedBucketTexts = (payslip?: Payslip): Record<string, string> =>
  Object.fromEntries(
    Object.entries(payslip?.buckets ?? {}).map(([code, n]) => [
      code,
      String(n),
    ]),
  )

/**
 * A payslip's CPF: the live contribution, the user's typed amounts and, for
 * an amend, the recorded CPF until an input it is calculated from changes
 * (gross salary or pay account; the form reports those via
 * `onCpfInputChanged`). The decision itself is {@link payslipCpf}.
 */
export function usePayslipCpf(args: UsePayslipCpfArgs): PayslipCpf & {
  /** The live computation, for the employer/total summary. */
  computed: DefinedContributionResponse | undefined
  setEmployeeContribution: (value: number) => void
  setBucket: (code: string, value: number) => void
  onCpfInputChanged: () => void
} {
  const { modalOpen, payslip } = args
  const [employeeOverride, setEmployeeOverride] = useState(() =>
    recordedEmployee(payslip),
  )
  const [bucketOverrides, setBucketOverrides] = useState(() =>
    recordedBucketTexts(payslip),
  )
  // Amend only: once set, the recorded CPF gives way to the computed one.
  const [inputsChanged, setInputsChanged] = useState(false)

  // Reset on open (render-phase reset; React "store previous value").
  const [prevOpen, setPrevOpen] = useState(modalOpen)
  if (modalOpen !== prevOpen) {
    setPrevOpen(modalOpen)
    if (modalOpen) {
      setEmployeeOverride(recordedEmployee(payslip))
      setBucketOverrides(recordedBucketTexts(payslip))
      setInputsChanged(false)
    }
  }

  const { data: computed } = useDefinedContribution(
    args.cpfApplies ? args.grossSalary : 0,
    args.cpfApplies ? args.currentAge : undefined,
    CPF_CURRENCY,
  )

  const cpf = payslipCpf({
    recorded:
      payslip?.cpfAssetId && !inputsChanged
        ? {
            cpfAssetId: payslip.cpfAssetId,
            employeeContribution: payslip.employeeContribution,
            buckets: payslip.buckets,
            currency: payslip.currency,
          }
        : undefined,
    planCpfAssetId: args.planCpfAssetId,
    cpfApplies: args.cpfApplies,
    payCurrency: args.payCurrency,
    computed,
    employeeOverride,
    bucketOverrides,
  })

  return {
    ...cpf,
    computed,
    setEmployeeContribution: (value) => setEmployeeOverride(String(value)),
    setBucket: (code, value) =>
      setBucketOverrides((prev) => ({ ...prev, [code]: String(value) })),
    onCpfInputChanged: () => {
      if (!payslip || inputsChanged) return
      setInputsChanged(true)
      setBucketOverrides({})
      setEmployeeOverride("")
    },
  }
}
