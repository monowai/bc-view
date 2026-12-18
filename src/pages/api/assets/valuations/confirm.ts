import { createApiHandler } from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"

// Marks the posted asset ids as valued today (svc-data); replies with the list.
export default createApiHandler({
  url: getDataUrl("/assets/valuations/confirm"),
  methods: ["POST"],
})
