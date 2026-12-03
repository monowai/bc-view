import {
  createApiHandler,
  sanitizePathParam,
} from "@utils/api/createApiHandler"
import { getDataUrl, getRetireUrl } from "@utils/api/bcConfig"

// An amend goes through svc-retire, which sets the CPF again; reads and
// deletes go to svc-data.
export default createApiHandler({
  url: (req) => {
    const path = `/payslips/${sanitizePathParam(req.query.batch, "batch")}/${sanitizePathParam(req.query.payDate, "payDate")}`
    return req.method === "PUT" ? getRetireUrl(path) : getDataUrl(path)
  },
  methods: ["GET", "PUT", "DELETE"],
})
