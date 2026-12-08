import type { NextApiRequest, NextApiResponse } from "next"
import statementsHandler from "@pages/api/independence/spend/statements"
import recordedHandler from "@pages/api/independence/spend/statements/recorded"

jest.mock("@lib/auth0", () => ({
  auth0: {
    getSession: jest.fn().mockResolvedValue({ user: { sub: "u" } }),
    getAccessToken: jest.fn().mockResolvedValue({ token: "t" }),
  },
}))

jest.mock("@utils/api/bcConfig", () => ({
  getRetireUrl: (path: string) => `http://retire${path}`,
}))

function makeRes(): NextApiResponse {
  const res = {
    status: jest.fn().mockReturnThis(),
    setHeader: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
    end: jest.fn().mockReturnThis(),
  }
  return res as unknown as NextApiResponse
}

const makeReq = (method: string, body?: unknown): NextApiRequest =>
  ({ method, headers: {}, query: {}, body }) as unknown as NextApiRequest

describe("spend statements route", () => {
  const mockFetch = jest.fn()

  beforeEach(() => {
    mockFetch.mockReset()
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ recorded: 1, skipped: 0, months: [] }),
      text: () => Promise.resolve('{"recorded":1,"skipped":0,"months":[]}'),
      headers: new Headers({ "content-type": "application/json" }),
    })
    global.fetch = mockFetch
  })

  it("should post a reviewed statement to svc-retire", async () => {
    const body = { currency: "SGD", lines: [] }
    await statementsHandler(makeReq("POST", body), makeRes())

    expect(mockFetch.mock.calls[0][0]).toBe("http://retire/spend/statements")
    expect(mockFetch.mock.calls[0][1]).toMatchObject({
      method: "POST",
      body: JSON.stringify(body),
    })
  })

  it("should reject a read of the statements", async () => {
    const res = makeRes()
    await statementsHandler(makeReq("GET"), res)

    expect(res.status).toHaveBeenCalledWith(405)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("should ask svc-retire how a statement's lines were recorded", async () => {
    const body = { currency: "SGD", lines: [] }
    await recordedHandler(makeReq("POST", body), makeRes())

    expect(mockFetch.mock.calls[0][0]).toBe(
      "http://retire/spend/statements/recorded",
    )
    expect(mockFetch.mock.calls[0][1]).toMatchObject({ method: "POST" })
  })
})
