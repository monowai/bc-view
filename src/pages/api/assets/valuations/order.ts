import { createApiHandler } from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"

// Stores the user's order of one institution's assets (svc-data); replies with the list.
export default createApiHandler({
  url: getDataUrl("/assets/valuations/order"),
  methods: ["PUT"],
})
