import {
  createApiHandler,
  sanitizePathParam,
} from "@utils/api/createApiHandler"
import { getRetireUrl } from "@utils/api/bcConfig"

// Replace the work plan's payslip template; the response is the work plan.
export default createApiHandler({
  url: (req) =>
    getRetireUrl(
      `/scenarios/${sanitizePathParam(req.query.scenarioId, "scenarioId")}/payslip-template`,
    ),
  methods: ["PUT"],
})
