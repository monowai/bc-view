import { createApiHandler } from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"

// The user's bank accounts and private funds, and which svc-data says are due
// a fresh value. It takes no parameter: svc-data decides the scope and window.
export default createApiHandler({
  url: getDataUrl("/assets/valuations"),
  methods: ["GET"],
})
