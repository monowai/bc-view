import { createApiHandler } from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"

// The signed-in user's institutions (svc-data). GET takes an optional
// country, which puts that country's first; nothing else is passed on.
export default createApiHandler({
  url: (req) => {
    const { country } = req.query
    return req.method === "GET" && typeof country === "string" && country
      ? `${getDataUrl("/institutions")}?${new URLSearchParams({ country })}`
      : getDataUrl("/institutions")
  },
  methods: ["GET", "POST"],
})
