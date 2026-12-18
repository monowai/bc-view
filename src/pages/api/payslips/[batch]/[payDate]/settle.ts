import {
  createApiHandler,
  sanitizePathParam,
} from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"

// The owner accepts a payslip recorded for them: svc-data settles every leg.
export default createApiHandler({
  url: (req) =>
    getDataUrl(
      `/payslips/${sanitizePathParam(req.query.batch, "batch")}/${sanitizePathParam(req.query.payDate, "payDate")}/settle`,
    ),
  methods: ["POST"],
  // The path names the payslip; there is no body to forward.
  bodyMethods: [],
})
