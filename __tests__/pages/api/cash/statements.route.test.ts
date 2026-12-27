import type { NextApiRequest, NextApiResponse } from "next"
import previewHandler from "@pages/api/cash/statements/preview"
import commitHandler from "@pages/api/cash/statements/commit"
import readHandler from "@pages/api/agent/reads/[id]"

jest.mock("@lib/auth0", () => ({
  auth0: {
    getSession: jest.fn().mockResolvedValue({ user: { sub: "u" } }),
    getAccessToken: jest.fn().mockResolvedValue({ token: "t" }),
  },
}))

jest.mock("@utils/api/bcConfig", () => ({
  getDataUrl: (path: string) => `http://data${path}`,
  getAgentUrl: (path: string) => `http://agent${path}`,
}))

const makeRes = (): NextApiResponse =>
  ({
    status: jest.fn().mockReturnThis(),
    setHeader: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
    end: jest.fn().mockReturnThis(),
  }) as unknown as NextApiResponse

const makeReq = (
  method: string,
  query: Record<string, string> = {},
  body?: unknown,
): NextApiRequest =>
  ({ method, headers: {}, query, body }) as unknown as NextApiRequest

describe("bank statement routes", () => {
  const mockFetch = jest.fn()

  beforeEach(() => {
    mockFetch.mockReset()
    mockFetch.mockResolvedValue({
      ok: true,
      status: 202,
      json: () => Promise.resolve({ id: "r1" }),
      text: () => Promise.resolve('{"id":"r1"}'),
      headers: new Headers({ "content-type": "application/json" }),
    })
    global.fetch = mockFetch
  })

  it.each([
    ["preview", previewHandler],
    ["commit", commitHandler],
  ])("should post a statement's %s to svc-data", async (name, handler) => {
    await handler(makeReq("POST", {}, { lines: [] }), makeRes())

    expect(mockFetch.mock.calls[0][0]).toBe(
      `http://data/cash/statements/${name}`,
    )
    expect(mockFetch.mock.calls[0][1]).toMatchObject({
      method: "POST",
      body: '{"lines":[]}',
    })
  })

  it("should pass on that a read is still pending", async () => {
    const res = makeRes()

    await readHandler(makeReq("GET", { id: "r1" }), res)

    expect(mockFetch.mock.calls[0][0]).toBe("http://agent/agent/reads/r1")
    expect(res.status).toHaveBeenCalledWith(202)
  })

  it("should refuse a read id that leaves its path", async () => {
    await readHandler(makeReq("GET", { id: "../quota" }), makeRes())

    expect(mockFetch).not.toHaveBeenCalled()
  })
})
