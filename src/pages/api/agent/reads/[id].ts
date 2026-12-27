import {
  createApiHandler,
  sanitizePathParam,
} from "@utils/api/createApiHandler"
import { getAgentUrl } from "@utils/api/bcConfig"

/** A read svc-agent keeps: still pending (202), or what it read. */
export default createApiHandler({
  url: (req) =>
    getAgentUrl(
      `/agent/reads/${encodeURIComponent(sanitizePathParam(req.query.id, "id"))}`,
    ),
})
