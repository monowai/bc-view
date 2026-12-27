import { asScalar, createApiHandler } from "@utils/api/createApiHandler"
import { getRetireUrl } from "@utils/api/bcConfig"

/** The delete flags passed on, each only as `true`. */
const DELETE_FLAGS = ["keepSpend", "restoreManual"]

/**
 * Reads or deletes one recorded statement; its id is kept to one path segment. A
 * delete may keep the statement's spend in the budget, or give back the manual spend
 * it took: only `keepSpend=true` and `restoreManual=true` are passed on.
 */
export default createApiHandler({
  url: (req) => {
    const path = `/spend/statements/${encodeURIComponent(asScalar(req.query.id))}`
    const flags =
      req.method?.toUpperCase() === "DELETE"
        ? DELETE_FLAGS.filter((flag) => asScalar(req.query[flag]) === "true")
        : []
    return getRetireUrl(
      flags.length
        ? `${path}?${flags.map((f) => `${f}=true`).join("&")}`
        : path,
    )
  },
  methods: ["GET", "DELETE"],
})
