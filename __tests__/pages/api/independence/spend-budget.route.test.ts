import type { NextApiRequest, NextApiResponse } from "next"
import budgetHandler from "@pages/api/independence/spend/budget"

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

const makeReq = (
  query: Record<string, unknown>,
  method = "GET",
): NextApiRequest =>
  ({ method, headers: {}, query }) as unknown as NextApiRequest

describe("spend budget route", () => {
  const mockFetch = jest.fn()

  beforeEach(() => {
    mockFetch.mockReset()
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ data: null }),
      text: () => Promise.resolve('{"data":null}'),
      headers: new Headers({ "content-type": "application/json" }),
    })
    global.fetch = mockFetch
  })

  it("should forward the current budget to svc-retire, dropping any params", async () => {
    await budgetHandler(makeReq({ skip: "x" }), makeRes())

    expect(mockFetch.mock.calls[0][0]).toBe("http://retire/spend/budget")
    expect(mockFetch.mock.calls[0][1]).toMatchObject({ method: "GET" })
  })

  it("should reject a write to the budget", async () => {
    const res = makeRes()
    await budgetHandler(makeReq({}, "POST"), res)

    expect(res.status).toHaveBeenCalledWith(405)
    expect(mockFetch).not.toHaveBeenCalled()
  })
})
