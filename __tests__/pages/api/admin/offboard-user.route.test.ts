import offboardHandler from "@pages/api/admin/users/[id]/index"
import adminHandler from "@pages/api/admin/users/[id]/admin"
import previewHandler from "@pages/api/admin/users/[id]/offboarding"
import { auth0 } from "@lib/auth0"
import { NextApiHandler } from "next"

jest.mock("@lib/auth0", () => ({
  auth0: {
    getSession: jest.fn(),
    getAccessToken: jest.fn(),
  },
}))

jest.mock("@utils/api/bcConfig", () => ({
  getDataUrl: (path = "") => `http://data.test${path}`,
  getAgentUrl: (path = "") => `http://agent.test${path}`,
  getRetireUrl: (path = "") => `http://retire.test${path}`,
  getRebalanceUrl: (path = "") => `http://rebalance.test${path}`,
}))

const PREVIEW = "GET http://data.test/admin/users/u1/offboarding"
const ACCOUNT = "DELETE http://data.test/admin/users/u1"
const CHATS = "DELETE http://agent.test/agent/conversations/users/u1"
const OWNERS = "ownerId=u1&ownerId=auth0%7Cone"
const PLANS = `DELETE http://retire.test/admin/plans?${OWNERS}`
const MODELS = `DELETE http://rebalance.test/admin/models?${OWNERS}`

const tokenWith = (scope: string): { token: string } => ({
  token: `h.${Buffer.from(JSON.stringify({ scope })).toString("base64")}.s`,
})

const requests: string[] = []
let failing: Record<string, number> = {}

beforeEach(() => {
  requests.length = 0
  failing = {}
  ;(auth0.getSession as jest.Mock).mockResolvedValue({ user: { sub: "a" } })
  ;(auth0.getAccessToken as jest.Mock).mockResolvedValue(
    tokenWith("beancounter:admin"),
  )
  jest.spyOn(console, "error").mockImplementation(() => {})
  global.fetch = jest.fn((url: string, init: RequestInit) => {
    const request = `${init.method} ${url}`
    requests.push(request)
    const status = failing[request] ?? 200
    const body =
      status !== 200
        ? { message: "refused" }
        : request === PREVIEW
          ? { data: { ownerIds: ["u1", "auth0|one"], summary: {} } }
          : { success: true }
    return Promise.resolve({
      ok: status === 200,
      status,
      statusText: "",
      json: () => Promise.resolve(body),
      text: () => Promise.resolve(JSON.stringify(body)),
    })
  }) as unknown as typeof fetch
})

async function call(
  handler: NextApiHandler,
  method: string,
  id = "u1",
): Promise<{ status: jest.Mock; json: jest.Mock }> {
  const res = {
    status: jest.fn().mockReturnThis(),
    setHeader: jest.fn().mockReturnThis(),
    json: jest.fn(),
    end: jest.fn(),
  }
  await handler({ method, query: { id }, headers: {} } as never, res as never)
  return res
}

describe("DELETE /api/admin/users/[id]", () => {
  it("deletes what every service holds, then closes the account last", async () => {
    const res = await call(offboardHandler, "DELETE")

    expect(requests[0]).toBe(PREVIEW)
    expect(requests.slice(1, 4).sort()).toEqual([CHATS, MODELS, PLANS].sort())
    expect(requests[4]).toBe(ACCOUNT)
    expect(requests).toHaveLength(5)
    expect(res.status).toHaveBeenCalledWith(200)
  })

  it("deletes nothing when svc-data refuses", async () => {
    failing = { [PREVIEW]: 400 }

    const res = await call(offboardHandler, "DELETE")

    expect(requests).toEqual([PREVIEW])
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it("leaves the account open, naming what was not deleted, when a service fails", async () => {
    failing = { [PLANS]: 500 }

    const res = await call(offboardHandler, "DELETE")

    expect(requests).not.toContain(ACCOUNT)
    expect(res.status).toHaveBeenCalledWith(502)
    expect(res.json.mock.calls[0][0].message).toContain("retirement plans")
  })

  it("refuses a caller who is signed out or not an admin, another method and a path in the id", async () => {
    ;(auth0.getSession as jest.Mock).mockResolvedValueOnce(null)
    expect((await call(offboardHandler, "DELETE")).status).toHaveBeenCalledWith(
      401,
    )
    ;(auth0.getAccessToken as jest.Mock).mockResolvedValueOnce(
      tokenWith("beancounter:user"),
    )
    expect((await call(offboardHandler, "DELETE")).status).toHaveBeenCalledWith(
      403,
    )
    expect((await call(offboardHandler, "GET")).status).toHaveBeenCalledWith(
      405,
    )
    expect(
      (await call(offboardHandler, "DELETE", "../x")).status,
    ).toHaveBeenCalledWith(400)
    expect(requests).toEqual([])
  })
})

describe("a user's role and offboarding preview", () => {
  it("proxies to svc-data", async () => {
    await call(adminHandler, "PUT")
    await call(adminHandler, "DELETE")
    await call(previewHandler, "GET")

    expect(requests).toEqual([
      "PUT http://data.test/admin/users/u1/admin",
      "DELETE http://data.test/admin/users/u1/admin",
      PREVIEW,
    ])
  })
})
