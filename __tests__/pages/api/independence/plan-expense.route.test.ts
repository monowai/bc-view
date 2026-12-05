import type { NextApiRequest, NextApiResponse } from "next"
import expenseHandler from "@pages/api/independence/plans/[id]/expenses/[expenseId]"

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

describe("plan expense route", () => {
  const mockFetch = jest.fn()

  beforeEach(() => {
    mockFetch.mockReset()
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ data: [] }),
      text: () => Promise.resolve('{"data":[]}'),
      headers: new Headers({ "content-type": "application/json" }),
    })
    global.fetch = mockFetch
  })

  it("should forward an update to svc-retire as PATCH with its body", async () => {
    const req = makeReq({ id: "p1", expenseId: "e1" }, "PATCH")
    req.body = { categoryLabelId: "food", monthlyAmount: 1 }
    await expenseHandler(req, makeRes())

    expect(mockFetch.mock.calls[0][0]).toBe(
      "http://retire/plans/p1/expenses/e1",
    )
    expect(mockFetch.mock.calls[0][1]).toMatchObject({
      method: "PATCH",
      body: JSON.stringify({ categoryLabelId: "food", monthlyAmount: 1 }),
    })
  })

  it("should forward a delete to svc-retire", async () => {
    await expenseHandler(
      makeReq({ id: "p1", expenseId: "e1" }, "DELETE"),
      makeRes(),
    )

    expect(mockFetch.mock.calls[0][1]).toMatchObject({ method: "DELETE" })
  })
})
