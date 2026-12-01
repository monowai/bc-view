import type { NextApiRequest, NextApiResponse } from "next"
import sheetHandler from "@pages/api/independence/spend/[month]/sheet"
import sheetsHandler from "@pages/api/independence/spend/sheets"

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

describe("spend sheet routes", () => {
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

  it("should forward a month's sheet to svc-retire", async () => {
    await sheetHandler(makeReq({ month: "2026-11" }), makeRes())

    expect(mockFetch.mock.calls[0][0]).toBe("http://retire/spend/2026-11/sheet")
    expect(mockFetch.mock.calls[0][1]).toMatchObject({ method: "GET" })
  })

  it("should reject a traversal month without calling svc-retire", async () => {
    const res = makeRes()
    await sheetHandler(makeReq({ month: "../plans" }), res)

    expect(mockFetch).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it("should reject a write to the sheet", async () => {
    const res = makeRes()
    await sheetHandler(makeReq({ month: "2026-11" }, "PUT"), res)

    expect(res.status).toHaveBeenCalledWith(405)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("should forward the sheets window, dropping unlisted params", async () => {
    await sheetsHandler(
      makeReq({ from: ["2025-01", "2025-02"], to: "2026-12", skip: "x" }),
      makeRes(),
    )

    expect(mockFetch.mock.calls[0][0]).toBe(
      "http://retire/spend/sheets?from=2025-01&to=2026-12",
    )
  })

  it("should forward the sheets list without a window", async () => {
    await sheetsHandler(makeReq({}), makeRes())

    expect(mockFetch.mock.calls[0][0]).toBe("http://retire/spend/sheets")
  })
})
