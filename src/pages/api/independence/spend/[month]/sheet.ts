import {
  createApiHandler,
  sanitizePathParam,
} from "@utils/api/createApiHandler"
import { getRetireUrl } from "@utils/api/bcConfig"

/** One month's spend form, built by svc-retire. */
export default createApiHandler({
  url: (req) =>
    getRetireUrl(`/spend/${sanitizePathParam(req.query.month, "month")}/sheet`),
  methods: ["GET"],
})
