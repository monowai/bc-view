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
  /** svc-retire's preview for the gross and pay date. */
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
  /**
   * CPF fields for the payslip request; empty when it carries no CPF. The
   * amounts are overrides: absent, svc-retire calculates them.
   */
  request: {
    cpfAssetId?: string
    employeeContribution?: number
    buckets?: DefinedContributionBucket[]
  }
}

/**
 * Decides a payslip's CPF. svc-retire calculates it on save; the preview is
 * what a new payslip shows. An amend keeps the recorded split (the payslip
 * says what was paid) until its inputs change, sending it as the override.
 * Recorded CPF also survives the CPF plan and account lists loading, so an
 * early save cannot drop it; only a move to a non-SGD account does. The
 * user's typed amounts are sent as overrides either way; typed buckets send
 * the whole split shown.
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
  const typed = (s: string | undefined): boolean => s !== undefined && s !== ""
  const buckets = base.map((b) => {
    const override = input.bucketOverrides[b.code]
    return {
      code: b.code,
      amount: typed(override) ? parseAmount(override) : b.amount,
    }
  })
  const employeeTyped = typed(input.employeeOverride)
  const employeeContribution = employeeTyped
    ? parseAmount(input.employeeOverride)
    : (recorded?.employeeContribution ?? computed?.employeeContribution)

  const sendsEmployee = employeeTyped || recorded !== undefined
  const sendsBuckets =
    recorded !== undefined ||
    base.some((b) => typed(input.bucketOverrides[b.code]))
  const request = showPension
    ? {
        cpfAssetId: recorded?.cpfAssetId ?? input.planCpfAssetId,
        ...(sendsEmployee ? { employeeContribution } : {}),
        ...(sendsBuckets ? { buckets } : {}),
      }
    : {}
  return { showPension, buckets, employeeContribution, request }
}
