import {
  createApiHandler,
  sanitizePathParam,
} from "@utils/api/createApiHandler"
import { getRetireUrl } from "@utils/api/bcConfig"

/** A month's spend form: rows, budgets and seeded actuals from svc-retire. */
export default createApiHandler({
  url: (req) =>
    getRetireUrl(`/spend/${sanitizePathParam(req.query.month, "month")}/sheet`),
})
