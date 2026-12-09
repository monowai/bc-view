import { asScalar, createApiHandler } from "@utils/api/createApiHandler"
import { getRetireUrl } from "@utils/api/bcConfig"
import { BcApiError } from "@components/errors/bcApiError"

/** A month's counted card lines in one category; only `month` and `category` are passed on, both required. */
export default createApiHandler({
  url: (req) => {
    const month = asScalar(req.query.month)
    const category = asScalar(req.query.category)
    if (!month || !category) {
      throw new BcApiError(
        400,
        "month and category are required",
        "Bad Request",
        undefined,
      )
    }
    const params = new URLSearchParams({ month, category })
    return getRetireUrl(`/spend/statements/lines?${params}`)
  },
  methods: ["GET"],
})
