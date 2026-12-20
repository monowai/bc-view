import { createApiHandler } from "@utils/api/createApiHandler"
import { getAgentUrl } from "@utils/api/bcConfig"

/**
 * Suggest how a transaction CSV maps onto Beancounter's columns. svc-agent
 * asks the model and checks the reply; the browser sends the header row and
 * a few sample rows. svc-agent's refusals (quota, AI off, could not suggest)
 * pass through with their status.
 */
export default createApiHandler({
  url: getAgentUrl("/agent/csv-mapping"),
  methods: ["POST"],
})
