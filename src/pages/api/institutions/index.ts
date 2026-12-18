import { createApiHandler } from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"

// The signed-in user's institutions (svc-data).
export default createApiHandler({
  url: getDataUrl("/institutions"),
  methods: ["GET", "POST"],
})
