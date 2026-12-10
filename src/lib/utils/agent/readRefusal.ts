import { describeAgentError } from "@lib/agent/agentErrors"

interface RefusalBody {
  message?: unknown
  error?: unknown
  /** svc-agent's machine code, e.g. "vision-refused". */
  code?: unknown
}

/** How one reader names what it reads, for its refusals. */
export interface ReadRefusalCopy {
  /** "image", "statement" */
  thing: string
  /** "image reader", "statement reader" */
  reader: string
  tooLarge: string
  wrongType: string
  /** A 422 that gives no reason. */
  unreadable: string
  /** A 403 that carries no known code. */
  noAccess: string
}

/**
 * Why svc-agent refused to read a file, in words for the user. The statuses
 * are its `ReadGate`'s. Its metering refusals carry a code, with the status
 * `TurnFailure` gives it: `ai-quota` on 429, `ai-disabled` and
 * `email-unverified` on 403; each is shown in the chat's words. Only the body's
 * code is read, never the status alone: 429 is also a provider's rate limit.
 */
export async function agentReadRefusal(
  res: Pick<Response, "status" | "json">,
  copy: ReadRefusalCopy,
): Promise<string> {
  const body = (await res.json().catch(() => null)) as RefusalBody | null
  const said =
    [body?.message, body?.error].find(
      (value): value is string => typeof value === "string" && value !== "",
    ) ?? ""
  const known = (): string | null => {
    const error = describeAgentError(body)
    return error.code === "unknown" ? null : `${error.title}. ${error.message}`
  }
  switch (res.status) {
    case 401:
      return "Your session has ended. Sign in again, then retry."
    case 413:
      return copy.tooLarge
    case 415:
      return copy.wrongType
    case 422:
      return said
        ? `Beancounter could not read that ${copy.thing}: ${said}`
        : copy.unreadable
    case 403:
      return known() ?? copy.noAccess
    case 502:
      if (body?.code === "vision-refused")
        return `The ${copy.reader} is not set up correctly, so nothing was read. Tell the administrator.`
      return `The ${copy.reader} is unavailable right now. Nothing was recorded. Try again in a few minutes.`
    default:
      return (
        known() ??
        (said ||
          `The ${copy.thing} could not be read (error ${res.status}). Try again.`)
      )
  }
}
