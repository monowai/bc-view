import { agentReadRefusal } from "@lib/agent/readRefusal"
import { STATEMENT_TOO_LARGE } from "@lib/agent/screenshotLimit"

/** svc-agent's code for an image of a statement, which waits on the user's consent to be sent whole. */
export const IMAGE_CONSENT = "image-consent-required"

/** Why svc-agent did not read a statement: the user's consent it waits on, or words for the user. */
export type StatementRefusal = { imageConsent: true } | { message: string }

export async function statementRefusal(
  res: Pick<Response, "status" | "json">,
): Promise<StatementRefusal> {
  const body = (await res.json().catch(() => null)) as {
    code?: unknown
  } | null
  if (res.status === 422 && body?.code === IMAGE_CONSENT)
    return { imageConsent: true }
  const message = await agentReadRefusal(
    { status: res.status, json: () => Promise.resolve(body) },
    {
      thing: "statement",
      reader: "statement reader",
      tooLarge: STATEMENT_TOO_LARGE,
      wrongType:
        "That file is not a statement Beancounter can read. Upload a PDF or an image of a page. For a DBS card, the CSV of its transactions works too.",
      unreadable: "Beancounter could not read that statement.",
      noAccess:
        "Your account cannot read statements. Ask the administrator to give it access.",
    },
  )
  return { message }
}
