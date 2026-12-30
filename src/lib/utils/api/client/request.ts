/**
 * Shared plumbing for the browser-side API modules in this folder
 * (`@utils/api/client/<domain>`). Each domain module owns its `/api/...`
 * URLs, SWR keys and request shapes; this file holds the few pieces they
 * all need.
 */

/**
 * A failed API call, keeping the HTTP status and the server's machine code,
 * where it gave one, so callers can branch on them.
 */
export class ApiError extends Error {
  readonly status: number
  readonly code?: string
  constructor(status: number, message: string, code?: string) {
    super(message)
    this.name = "ApiError"
    this.status = status
    this.code = code
  }
}

/** Reads the BFF's error envelope (see responseWriter); empty when there is none. */
async function readFailure(
  res: Response,
): Promise<{ message?: string; code?: string }> {
  const data = (await res.json().catch(() => null)) as {
    message?: string
    error?: string
    code?: string
  } | null
  return {
    message: data?.message || data?.error || undefined,
    code: data?.code || undefined,
  }
}

/**
 * The reason a failed response gives, read from the BFF's JSON envelope
 * (`{ error, message, code }`, see responseWriter): `message`, then `error`.
 * `undefined` when the body is empty, not JSON, or names no reason, so the
 * caller's own fallback text applies.
 */
export async function readServerMessage(
  res: Response,
): Promise<string | undefined> {
  return (await readFailure(res)).message
}

/**
 * Throws {@link ApiError} for a failed response: the server's reason, or
 * [fallback], and its code.
 */
export async function throwIfFailed(
  res: Response,
  fallback: string,
): Promise<void> {
  if (!res.ok) {
    const { message, code } = await readFailure(res)
    throw new ApiError(res.status, message ?? fallback, code)
  }
}

/**
 * What a successful response carries in its `{ data }` envelope. A failed
 * response, or one with no data or a body that is not JSON, throws
 * {@link ApiError}: no data is a broken reply, never "nothing found".
 */
export async function dataOrThrow<T>(
  res: Response,
  fallback: string,
): Promise<T> {
  await throwIfFailed(res, fallback)
  const body = (await res.json().catch(() => null)) as {
    data?: T | null
  } | null
  if (body?.data == null) throw new ApiError(res.status, fallback)
  return body.data
}

/** RequestInit for a JSON request; the body is omitted when undefined. */
export function jsonInit(method: string, body?: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }
}
