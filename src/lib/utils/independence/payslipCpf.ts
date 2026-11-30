import type { DefinedContributionBucket } from "@components/features/independence/useDefinedContribution"
import { CPF_CURRENCY } from "@utils/independence/cpf"

/** A typed amount; anything unparseable counts as zero. */
export const parseAmount = (s: string): number => {
  const n = parseFloat(s)
  return isNaN(n) ? 0 : n
}

export interface PayslipCpfInput {
  /**
   * The amended payslip's recorded CPF while it still stands: absent for a
   * new payslip, one recorded without CPF, or once an input the CPF is
   * calculated from has changed.
   */
  recorded?: {
    cpfAssetId: string
    employeeContribution: number
    buckets: Record<string, number>
    /** The recorded pay currency. */
    currency: string
  }
  /** The user's CPF asset, from their policy config. */
  planCpfAssetId?: string
  /** The user has a CPF asset and pay goes into an SGD account. */
  cpfApplies: boolean
  /** The selected pay account's currency; undefined while lists load. */
  payCurrency?: string
  /** The live contribution computed from gross and age. */
  computed?: {
    employeeContribution: number
    buckets?: DefinedContributionBucket[]
  }
  /** Typed employee contribution; "" takes the computed one. */
  employeeOverride: string
  /** Typed amounts by bucket code; "" or absent takes the base amount. */
  bucketOverrides: Record<string, string>
}

export interface PayslipCpf {
  /** Show the pension box. */
  showPension: boolean
  /** Buckets to show and send: the base split with the user's overrides. */
  buckets: DefinedContributionBucket[]
  employeeContribution: number | undefined
  /** CPF fields for the payslip request; empty when it carries no CPF. */
  request: {
    cpfAssetId?: string
    employeeContribution?: number
    buckets?: DefinedContributionBucket[]
  }
}

/**
 * Decides a payslip's CPF. A new payslip takes the computed contribution;
 * an amend keeps the recorded split (the payslip says what was paid, not
 * what today's rates compute) until its inputs change. Recorded CPF also
 * survives the CPF plan and account lists loading, so an early save cannot
 * drop it; only a move to a non-SGD account does. The user's typed amounts
 * apply on top either way.
 */
export function payslipCpf(input: PayslipCpfInput): PayslipCpf {
  const { recorded, computed } = input
  const keepsRecorded =
    recorded !== undefined &&
    (input.payCurrency ?? recorded.currency) === CPF_CURRENCY
  const showPension = input.cpfApplies || keepsRecorded

  const base: DefinedContributionBucket[] = recorded
    ? Object.entries(recorded.buckets).map(([code, amount]) => ({
        code,
        amount,
      }))
    : (computed?.buckets ?? [])
  const buckets = base.map((b) => {
    const override = input.bucketOverrides[b.code]
    return {
      code: b.code,
      amount:
        override !== undefined && override !== ""
          ? parseAmount(override)
          : b.amount,
    }
  })
  const employeeContribution =
    input.employeeOverride !== ""
      ? parseAmount(input.employeeOverride)
      : (recorded?.employeeContribution ?? computed?.employeeContribution)

  // Recorded CPF needs no recompute to post; a new one waits for it.
  const hasContribution = recorded !== undefined || computed !== undefined
  const request =
    showPension && hasContribution
      ? {
          cpfAssetId: recorded?.cpfAssetId ?? input.planCpfAssetId,
          employeeContribution,
          buckets,
        }
      : {}
  return { showPension, buckets, employeeContribution, request }
}
