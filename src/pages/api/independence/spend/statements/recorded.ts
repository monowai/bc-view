import { createApiHandler } from "@utils/api/createApiHandler"
import { getRetireUrl } from "@utils/api/bcConfig"

/** How a statement's lines were recorded before; takes no params. */
export default createApiHandler({
  url: getRetireUrl("/spend/statements/recorded"),
  methods: ["POST"],
})
