import {
  createApiHandler,
  sanitizePathParam,
} from "@utils/api/createApiHandler"
import { getRetireUrl } from "@utils/api/bcConfig"

/** Changes how one account's statements are recorded; its id is kept to one path segment. */
export default createApiHandler({
  url: (req) =>
    getRetireUrl(
      `/spend/statements/accounts/${encodeURIComponent(sanitizePathParam(req.query.id, "id"))}`,
    ),
  methods: ["PUT"],
})
