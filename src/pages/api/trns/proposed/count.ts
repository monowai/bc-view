import { createApiHandler } from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"
import { PAYSLIP_PROVIDER } from "@lib/independence/payslipRef"

const ALLOWED_SCOPES = new Set(["OWNED", "MANAGED", "ALL"])

function resolveScope(raw: unknown): string {
  const value = Array.isArray(raw) ? raw[0] : raw
  const normalised = typeof value === "string" ? value.toUpperCase() : ""
  return ALLOWED_SCOPES.has(normalised) ? normalised : "ALL"
}

/** The providers whose transactions a caller may leave out of the count. */
const EXCLUDABLE_PROVIDERS = new Set([PAYSLIP_PROVIDER])

function resolveExcludedProvider(raw: unknown): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  return typeof value === "string" && EXCLUDABLE_PROVIDERS.has(value)
    ? value
    : null
}

export default createApiHandler({
  url: (req) => {
    const params = new URLSearchParams({ scope: resolveScope(req.query.scope) })
    const excluded = resolveExcludedProvider(req.query.excludeProvider)
    if (excluded) params.set("excludeProvider", excluded)
    return getDataUrl(`/trns/proposed/count?${params}`)
  },
})
