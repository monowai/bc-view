import { createApiHandler } from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"

/** Records a bank statement's confirmed lines into a cash account, all or nothing. */
export default createApiHandler({
  url: getDataUrl("/cash/statements/commit"),
  methods: ["POST"],
})
