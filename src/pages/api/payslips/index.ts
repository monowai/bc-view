import { createApiHandler } from "@utils/api/createApiHandler"
import { getDataUrl, getRetireUrl } from "@utils/api/bcConfig"

// svc-retire sets a new payslip's CPF, then records it in svc-data.
export default createApiHandler({
  url: (req) =>
    req.method === "POST" ? getRetireUrl("/payslips") : getDataUrl("/payslips"),
  methods: ["GET", "POST"],
})
