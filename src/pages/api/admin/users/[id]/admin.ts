import {
  createApiHandler,
  sanitizePathParam,
} from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"

/** PUT stores the administrator role for a user; DELETE removes it. */
export default createApiHandler({
  url: (req) =>
    getDataUrl(
      `/admin/users/${encodeURIComponent(sanitizePathParam(req.query.id, "user id"))}/admin`,
    ),
  methods: ["PUT", "DELETE"],
  bodyMethods: [],
})
