import { asScalar, createApiHandler } from "@utils/api/createApiHandler"
import { getRetireUrl } from "@utils/api/bcConfig"

/** The recorded spend months, newest first; only `from` and `to` pass through. */
export default createApiHandler({
  url: (req) => {
    const params = new URLSearchParams()
    for (const name of ["from", "to"]) {
      const value = asScalar(req.query[name])
      if (value) params.set(name, value)
    }
    const query = params.toString()
    const url = getRetireUrl("/spend/sheets")
    return query ? `${url}?${query}` : url
  },
})
