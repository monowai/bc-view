import { useState } from "react"
import { amountOrBlank } from "@components/ui/MathInput"
import type { CpfSource, Payslip } from "types/beancounter"
import {
  DefinedContributionResponse,
  usePayslipCpfPreview,
} from "@components/features/independence/useDefinedContribution"
import { PayslipCpf, payslipCpf } from "@lib/independence/payslipCpf"

export interface UsePayslipCpfArgs {
  modalOpen: boolean
  /** The payslip being amended; undefined when recording a new one. */
  payslip?: Payslip
  planCpfAssetId?: string
  cpfApplies: boolean
  payCurrency?: string
  grossSalary: number
  /** yyyy-MM-dd: the server takes the owner's age and rates at this date. */
  payDate: string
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
 * A payslip's CPF: svc-retire's preview, the user's typed amounts and, for
 * an amend, the recorded CPF until an input it is calculated from changes
 * (gross salary, pay date or pay account; the form reports those via
 * `onCpfInputChanged`). The decision itself is {@link payslipCpf}.
 */
export function usePayslipCpf(args: UsePayslipCpfArgs): PayslipCpf & {
  /** svc-retire's preview, for the employer/total summary. */
  computed: DefinedContributionResponse | undefined
  /**
   * How the amended payslip's CPF was recorded, while the recorded CPF is
   * shown; undefined for a new payslip, once a CPF input changes, or once a
   * CPF amount is keyed.
   */
  recordedSource: CpfSource | undefined
  setEmployeeContribution: (value: number | undefined) => void
  setBucket: (code: string, value: number | undefined) => void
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
  // Once a CPF amount is keyed, the recorded source no longer describes it.
  const [cpfKeyed, setCpfKeyed] = useState(false)

  // Reset on open (render-phase reset; React "store previous value").
  const [prevOpen, setPrevOpen] = useState(modalOpen)
  if (modalOpen !== prevOpen) {
    setPrevOpen(modalOpen)
    if (modalOpen) {
      setEmployeeOverride(recordedEmployee(payslip))
      setBucketOverrides(recordedBucketTexts(payslip))
      setInputsChanged(false)
      setCpfKeyed(false)
    }
  }

  const { data: computed } = usePayslipCpfPreview(
    args.cpfApplies ? args.grossSalary : 0,
    args.payDate,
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
    recordedSource: inputsChanged || cpfKeyed ? undefined : payslip?.cpfSource,
    setEmployeeContribution: (value) => {
      setCpfKeyed(true)
      setEmployeeOverride(amountOrBlank(value))
    },
    setBucket: (code, value) => {
      setCpfKeyed(true)
      setBucketOverrides((prev) => ({ ...prev, [code]: amountOrBlank(value) }))
    },
    onCpfInputChanged: () => {
      if (!payslip || inputsChanged) return
      setInputsChanged(true)
      setBucketOverrides({})
      setEmployeeOverride("")
    },
  }
}
