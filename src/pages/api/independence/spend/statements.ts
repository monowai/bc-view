import { createApiHandler } from "@utils/api/createApiHandler"
import { getRetireUrl } from "@utils/api/bcConfig"

/** Lists the recorded card statements, or records a reviewed one; takes no params. */
export default createApiHandler({
  url: getRetireUrl("/spend/statements"),
  methods: ["GET", "POST"],
})
