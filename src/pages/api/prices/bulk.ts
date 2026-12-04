import { createApiHandler } from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"

/**
 * Proxies `POST /prices/bulk` to svc-data: the stored price on or before each
 * requested date, per asset. Database only; never calls a market provider.
 */
export default createApiHandler({
  url: getDataUrl("/prices/bulk"),
  methods: ["POST"],
})
