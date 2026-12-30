/**
 * Whether the money in a policy's sub-account can be spent. A CPF Retirement
 * Account never can, whatever flag it was saved with: it is set aside to pay
 * CPF LIFE.
 */
export const isSpendable = (
  policyType: string | null | undefined,
  { code, liquid }: { code: string; liquid?: boolean },
): boolean => (liquid ?? true) && !(policyType === "CPF" && code === "RA")
