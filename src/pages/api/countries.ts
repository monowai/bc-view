import { createApiHandler } from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"

// The countries a picker offers, the signed-in user's own first (svc-data).
export default createApiHandler({ url: getDataUrl("/countries") })
