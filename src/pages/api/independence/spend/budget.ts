import { createApiHandler } from "@utils/api/createApiHandler"
import { getRetireUrl } from "@utils/api/bcConfig"

/** The budget the caller's spend is measured against; takes no params. */
export default createApiHandler({
  url: getRetireUrl("/spend/budget"),
})
