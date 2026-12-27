import { createApiHandler } from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"

/** Matches a bank statement's lines to a cash account; writes nothing. */
export default createApiHandler({
  url: getDataUrl("/cash/statements/preview"),
  methods: ["POST"],
})
