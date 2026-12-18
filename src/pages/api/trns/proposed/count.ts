import { createApiHandler } from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"
import { PAYSLIP_PROVIDER } from "@lib/independence/payslipRef"

const ALLOWED_SCOPES = new Set(["OWNED", "MANAGED", "ALL"])

function resolveScope(raw: unknown): string {
  const value = Array.isArray(raw) ? raw[0] : raw
  const normalised = typeof value === "string" ? value.toUpperCase() : ""
  return ALLOWED_SCOPES.has(normalised) ? normalised : "ALL"
}

export default createApiHandler({
  url: (req) => {
    const params = new URLSearchParams({ scope: resolveScope(req.query.scope) })
    // Payslip legs are the only ones a caller may leave out of the count.
    const raw = req.query.excludeProvider
    if ((Array.isArray(raw) ? raw[0] : raw) === PAYSLIP_PROVIDER)
      params.set("excludeProvider", PAYSLIP_PROVIDER)
    return getDataUrl(`/trns/proposed/count?${params}`)
  },
})
