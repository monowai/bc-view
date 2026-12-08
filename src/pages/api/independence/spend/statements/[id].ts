import { createApiHandler } from "@utils/api/createApiHandler"
import { getRetireUrl } from "@utils/api/bcConfig"

/** Deletes one recorded statement; its id is kept to one path segment. */
export default createApiHandler({
  url: (req) =>
    getRetireUrl(
      `/spend/statements/${encodeURIComponent(String(req.query.id))}`,
    ),
  methods: ["DELETE"],
})
