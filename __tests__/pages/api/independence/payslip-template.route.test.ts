import type { NextApiRequest, NextApiResponse } from "next"
import handler from "@pages/api/independence/work-scenarios/[scenarioId]/payslip-template"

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
  method: string,
  body?: unknown,
): NextApiRequest =>
  ({ method, headers: {}, query, body }) as unknown as NextApiRequest

const template = {
  payDay: 25,
  grossSalary: 6000,
  tax: 500,
  portfolioId: "pf-1",
  cashAssetId: "cash-sgd",
}

describe("payslip template route", () => {
  const mockFetch = jest.fn()

  beforeEach(() => {
    mockFetch.mockReset()
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({}),
      text: () => Promise.resolve("{}"),
      headers: new Headers({ "content-type": "application/json" }),
    })
    global.fetch = mockFetch
  })

  it("should forward the PUT and its body to svc-retire", async () => {
    await handler(makeReq({ scenarioId: "ws-1" }, "PUT", template), makeRes())

    const [url, init] = mockFetch.mock.calls[0]
    expect(url).toBe("http://retire/scenarios/ws-1/payslip-template")
    expect(init).toMatchObject({ method: "PUT" })
    expect(JSON.parse(init.body)).toEqual(template)
  })

  it("should reject any other method", async () => {
    const res = makeRes()
    await handler(makeReq({ scenarioId: "ws-1" }, "GET"), res)

    expect(res.status).toHaveBeenCalledWith(405)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("should reject a traversal scenario id without calling svc-retire", async () => {
    const res = makeRes()
    await handler(makeReq({ scenarioId: "../plans" }, "PUT", template), res)

    expect(mockFetch).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(400)
  })
})
