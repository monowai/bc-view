import { createApiHandler } from "@utils/api/createApiHandler"
import { getRetireUrl } from "@utils/api/bcConfig"

/** Records a reviewed card statement into the spend log; takes no params. */
export default createApiHandler({
  url: getRetireUrl("/spend/statements"),
  methods: ["POST"],
})
