import {
  createApiHandler,
  sanitizePathParam,
} from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"

export default createApiHandler({
  url: (req) =>
    getDataUrl(
      `/payslips/${sanitizePathParam(req.query.batch, "batch")}/${sanitizePathParam(req.query.payDate, "payDate")}`,
    ),
  methods: ["GET", "PUT", "DELETE"],
})
