/** Browser-side calls for a bank statement: its read, and its lines in a cash account. */
import type {
  AccountStatementCommitRequest,
  AccountStatementPreview,
  AccountStatementPreviewRequest,
} from "types/beancounter"
import type { StatementCategory } from "types/independence"
import {
  ApiError,
  jsonInit,
  readServerMessage,
} from "@utils/api/client/request"
import { statementForm } from "@utils/api/client/independence"

export const bankStatementReadUrl = "/api/agent/bank-statement"
export const accountPreviewUrl = "/api/cash/statements/preview"
export const accountCommitUrl = "/api/cash/statements/commit"

/** Said when the lines could not be matched and no reason was given. */
export const ACCOUNT_CHECK_FAILED =
  "Could not check the lines against the account."

/** svc-agent is still reading. */
const PENDING = 202
const POLL_MS = 2000

const pause = (signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, POLL_MS)
    signal.addEventListener("abort", () => {
      clearTimeout(timer)
      resolve()
    })
  })

/**
 * Have a bank account statement read, as `readStatement` has a card's. svc-agent reads it in the
 * background: this answers once the read is done, with what it read or why it could not.
 */
export async function readBankStatement(
  file: File,
  categories: StatementCategory[],
  signal: AbortSignal,
  consent = false,
): Promise<Response> {
  let res = await fetch(bankStatementReadUrl, {
    method: "POST",
    body: statementForm(file, categories, consent),
    signal,
  })
  if (res.status !== PENDING) return res
  const { id } = (await res.json()) as { id: string }
  while (res.status === PENDING) {
    await pause(signal)
    res = await fetch(`/api/agent/reads/${encodeURIComponent(id)}`, { signal })
  }
  return res
}

const refused = async (res: Response, fallback: string): Promise<ApiError> =>
  new ApiError(res.status, (await readServerMessage(res)) || fallback)

/** What recording the statement's lines would do to the cash account. Writes nothing. */
export async function previewAccountStatement(
  request: AccountStatementPreviewRequest,
): Promise<AccountStatementPreview> {
  const res = await fetch(accountPreviewUrl, jsonInit("POST", request))
  if (!res.ok) throw await refused(res, ACCOUNT_CHECK_FAILED)
  return ((await res.json()) as { data: AccountStatementPreview }).data
}

/** Records the confirmed lines, all or nothing. */
export async function commitAccountStatement(
  request: AccountStatementCommitRequest,
): Promise<void> {
  const res = await fetch(accountCommitUrl, jsonInit("POST", request))
  if (!res.ok)
    throw await refused(res, "The lines could not be recorded in the account.")
}
