import { createApiHandler } from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"

// The caller's assets that take an institution and have none, counted and
// listed by svc-data. It takes no parameter.
export default createApiHandler({
  url: getDataUrl("/assets/institutions/missing"),
  methods: ["GET"],
})
