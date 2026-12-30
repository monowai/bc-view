/** Browser-side calls for a bank statement: its read, and its lines in a cash account. */
import type {
  AccountStatementCommitRequest,
  AccountStatementPreview,
  AccountStatementPreviewRequest,
} from "types/beancounter"
import type { StatementCategory } from "types/independence"
import { dataOrThrow, jsonInit, throwIfFailed } from "@utils/api/client/request"
import { parseWarnings } from "@utils/trns/tradeSubmit"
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
    const done = (): void => {
      clearTimeout(timer)
      signal.removeEventListener("abort", done)
      resolve()
    }
    const timer = setTimeout(done, POLL_MS)
    signal.addEventListener("abort", done)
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

const ACCOUNT_STATEMENT = "account-statement"

/** The cache key of what [request]'s lines do in the cash account. */
export const accountStatementKey = (
  request: AccountStatementPreviewRequest,
): [string, string] => [ACCOUNT_STATEMENT, JSON.stringify(request)]

export const isAccountStatementKey = (key: unknown): boolean =>
  Array.isArray(key) && key[0] === ACCOUNT_STATEMENT

/** What recording the statement's lines would do to the cash account. Writes nothing. */
export async function previewAccountStatement(
  request: AccountStatementPreviewRequest,
): Promise<AccountStatementPreview> {
  const res = await fetch(accountPreviewUrl, jsonInit("POST", request))
  return dataOrThrow<AccountStatementPreview>(res, ACCOUNT_CHECK_FAILED)
}

/** Records the confirmed lines, all or nothing, and returns what to check in the cash after. */
export async function commitAccountStatement(
  request: AccountStatementCommitRequest,
): Promise<string[]> {
  const res = await fetch(accountCommitUrl, jsonInit("POST", request))
  await throwIfFailed(res, "The lines could not be recorded in the account.")
  return parseWarnings(res)
}
