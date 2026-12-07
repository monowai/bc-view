import { agentReadRefusal } from "@lib/agent/readRefusal"
import { STATEMENT_TOO_LARGE } from "@lib/agent/screenshotLimit"

/** What the user is told when svc-agent does not read a statement. */
export function statementRefusal(res: Response): Promise<string> {
  return agentReadRefusal(res, {
    thing: "statement",
    reader: "statement reader",
    tooLarge: STATEMENT_TOO_LARGE,
    wrongType:
      "That file is not a statement Beancounter can read. Upload a PDF, or an image of a page.",
    unreadable: "Beancounter could not read that statement.",
    noAccess:
      "Your account cannot read statements. Ask the administrator to give it access.",
  })
}
