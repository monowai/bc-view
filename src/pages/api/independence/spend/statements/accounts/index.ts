import { createApiHandler } from "@utils/api/createApiHandler"
import { getRetireUrl } from "@utils/api/bcConfig"

/** How the statements of each of the user's accounts are recorded; takes no params. */
export default createApiHandler({
  url: getRetireUrl("/spend/statements/accounts"),
  methods: ["GET"],
})
