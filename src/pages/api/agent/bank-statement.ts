import { createUploadProxyHandler } from "@utils/api/uploadHandler"
import { getAgentUrl } from "@utils/api/bcConfig"
import { MAX_READ_BYTES, STATEMENT_TOO_LARGE } from "@lib/agent/screenshotLimit"

/**
 * Sends a bank account statement, and the user's categories, to svc-agent, which reads it
 * in the background: the answer is the read to ask after at `/api/agent/reads/{id}`.
 * Records nothing. Every call is a paid model call.
 */
export default createUploadProxyHandler({
  url: getAgentUrl("/agent/reads/bank-statement"),
  maxFileBytes: MAX_READ_BYTES,
  tooLargeMessage: STATEMENT_TOO_LARGE,
})

// The multipart body is streamed to svc-agent as it arrives, not parsed here.
export const config = {
  api: {
    bodyParser: false,
  },
}
