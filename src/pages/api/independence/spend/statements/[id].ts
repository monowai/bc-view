import { asScalar, createApiHandler } from "@utils/api/createApiHandler"
import { getRetireUrl } from "@utils/api/bcConfig"

/**
 * Reads or deletes one recorded statement; its id is kept to one path segment. A
 * delete may keep the statement's spend in the budget: only `keepSpend=true` is passed on.
 */
export default createApiHandler({
  url: (req) => {
    const path = `/spend/statements/${encodeURIComponent(asScalar(req.query.id))}`
    const keepSpend =
      req.method?.toUpperCase() === "DELETE" &&
      asScalar(req.query.keepSpend) === "true"
    return getRetireUrl(keepSpend ? `${path}?keepSpend=true` : path)
  },
  methods: ["GET", "DELETE"],
})
