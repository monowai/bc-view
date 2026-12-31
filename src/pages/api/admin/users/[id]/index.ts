import { NextApiRequest, NextApiResponse } from "next"
import { auth0 } from "@lib/auth0"
import { BcApiError } from "@components/errors/bcApiError"
import { sanitizePathParam } from "@utils/api/createApiHandler"
import {
  getAgentUrl,
  getDataUrl,
  getRebalanceUrl,
  getRetireUrl,
} from "@utils/api/bcConfig"
import { requestInit } from "@utils/api/fetchHelper"
import handleResponse, {
  fetchError,
  handleErrors,
} from "@utils/api/responseWriter"
import { UserOffboarding } from "types/admin"

/**
 * DELETE offboards a user on an administrator's behalf: what the other services
 * hold first, then their svc-data account. svc-data is asked beforehand whether
 * the user may be offboarded, so a refusal deletes nothing; and it closes the
 * account last, so a service that fails leaves the user listed to try again.
 * Every service checks that the caller is an administrator.
 */
export default async function offboardUserHandler(
  req: NextApiRequest,
  res: NextApiResponse,
): Promise<void> {
  try {
    const session = await auth0.getSession(req)
    if (!session) {
      res.status(401).json({ error: "Not authenticated" })
      return
    }
    if (req.method !== "DELETE") {
      res.setHeader("Allow", ["DELETE"])
      res.status(405).end(`Method ${req.method} Not Allowed`)
      return
    }
    const id = encodeURIComponent(sanitizePathParam(req.query.id, "user id"))
    const { token } = await auth0.getAccessToken(req, res)
    const remove = (url: string): Promise<Response> =>
      fetch(url, requestInit(token, "DELETE", req))

    const preview = await fetch(
      getDataUrl(`/admin/users/${id}/offboarding`),
      requestInit(token, "GET", req),
    )
    if (!preview.ok) await handleErrors(preview)
    const { data } = (await preview.json()) as { data: UserOffboarding }
    const owners = new URLSearchParams(
      data.ownerIds.map((ownerId) => ["ownerId", ownerId]),
    )

    const elsewhere = {
      "AI chats": getAgentUrl(`/agent/conversations/users/${id}`),
      "retirement plans": getRetireUrl(`/admin/plans?${owners}`),
      "rebalance models": getRebalanceUrl(`/admin/models?${owners}`),
    }
    const outcomes = await Promise.all(
      Object.entries(elsewhere).map(async ([what, url]) => {
        const response = await remove(url).catch(() => null)
        return { what, ok: response?.ok === true }
      }),
    )
    const failed = outcomes.filter(({ ok }) => !ok).map(({ what }) => what)
    if (failed.length > 0) {
      throw new BcApiError(
        502,
        `Could not delete the user's ${failed.join(" or ")}. Their account is still open; try again.`,
        "OFFBOARD_INCOMPLETE",
        undefined,
      )
    }

    await handleResponse(await remove(getDataUrl(`/admin/users/${id}`)), res)
  } catch (error: unknown) {
    fetchError(req, res, error)
  }
}
