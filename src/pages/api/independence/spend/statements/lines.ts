import { asScalar, createApiHandler } from "@utils/api/createApiHandler"
import { getRetireUrl } from "@utils/api/bcConfig"

/** A month's counted card lines in one category; only `month` and `category` are passed on. */
export default createApiHandler({
  url: (req) => {
    const params = new URLSearchParams({
      month: asScalar(req.query.month),
      category: asScalar(req.query.category),
    })
    return getRetireUrl(`/spend/statements/lines?${params}`)
  },
  methods: ["GET"],
})
