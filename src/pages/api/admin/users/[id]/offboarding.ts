import {
  createApiHandler,
  sanitizePathParam,
} from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"

/** What offboarding a user would delete from svc-data; refused when they cannot be offboarded. */
export default createApiHandler({
  url: (req) =>
    getDataUrl(
      `/admin/users/${encodeURIComponent(sanitizePathParam(req.query.id, "user id"))}/offboarding`,
    ),
})
