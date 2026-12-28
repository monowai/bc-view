import type { NextApiRequest, NextApiResponse } from "next"
import statementsHandler from "@pages/api/independence/spend/statements"
import recordedHandler from "@pages/api/independence/spend/statements/recorded"
import statementHandler from "@pages/api/independence/spend/statements/[id]"
import linesHandler from "@pages/api/independence/spend/statements/lines"
import accountsHandler from "@pages/api/independence/spend/statements/accounts"
import accountHandler from "@pages/api/independence/spend/statements/accounts/[id]"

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

  it("should list the recorded statements", async () => {
    await statementsHandler(makeReq("GET"), makeRes())

    expect(mockFetch.mock.calls[0][0]).toBe("http://retire/spend/statements")
    expect(mockFetch.mock.calls[0][1]).toMatchObject({ method: "GET" })
  })

  it("should delete one recorded statement, its id kept to one path segment", async () => {
    const req = {
      ...makeReq("DELETE"),
      query: { id: "s1/../x" },
    } as unknown as NextApiRequest
    await statementHandler(req, makeRes())

    expect(mockFetch.mock.calls[0][0]).toBe(
      "http://retire/spend/statements/s1%2F..%2Fx",
    )
    expect(mockFetch.mock.calls[0][1]).toMatchObject({ method: "DELETE" })
  })

  it("should forward keepSpend when deleting a statement whose spend stays in the budget", async () => {
    const req = {
      ...makeReq("DELETE"),
      query: { id: "s1", keepSpend: "true", other: "x" },
    } as unknown as NextApiRequest
    await statementHandler(req, makeRes())

    expect(mockFetch.mock.calls[0][0]).toBe(
      "http://retire/spend/statements/s1?keepSpend=true",
    )
    expect(mockFetch.mock.calls[0][1]).toMatchObject({ method: "DELETE" })
  })

  it("should forward restoreManual when deleting a statement that gives back manual spend", async () => {
    const req = {
      ...makeReq("DELETE"),
      query: { id: "s1", restoreManual: "true", other: "x" },
    } as unknown as NextApiRequest
    await statementHandler(req, makeRes())

    expect(mockFetch.mock.calls[0][0]).toBe(
      "http://retire/spend/statements/s1?restoreManual=true",
    )
  })

  it("should not forward keepSpend when reading a statement", async () => {
    const req = {
      ...makeReq("GET"),
      query: { id: "s1", keepSpend: "true" },
    } as unknown as NextApiRequest
    await statementHandler(req, makeRes())

    expect(mockFetch.mock.calls[0][0]).toBe("http://retire/spend/statements/s1")
  })

  it("should read one recorded statement's lines, its id kept to one path segment", async () => {
    const req = {
      ...makeReq("GET"),
      query: { id: "s1/../x" },
    } as unknown as NextApiRequest
    await statementHandler(req, makeRes())

    expect(mockFetch.mock.calls[0][0]).toBe(
      "http://retire/spend/statements/s1%2F..%2Fx",
    )
    expect(mockFetch.mock.calls[0][1]).toMatchObject({ method: "GET" })
  })

  it("should read the first id when the id is given twice", async () => {
    const req = {
      ...makeReq("GET"),
      query: { id: ["s1", "s2"] },
    } as unknown as NextApiRequest
    await statementHandler(req, makeRes())

    expect(mockFetch.mock.calls[0][0]).toBe("http://retire/spend/statements/s1")
  })

  it("should reject a change to a recorded statement other than its deletion", async () => {
    const res = makeRes()
    await statementHandler(
      { ...makeReq("PUT"), query: { id: "s1" } } as unknown as NextApiRequest,
      res,
    )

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

  it("should ask for a month's card lines in one category, passing on only month and category", async () => {
    const req = {
      ...makeReq("GET"),
      query: { month: "2026-11", category: "a b&c", other: "x" },
    } as unknown as NextApiRequest
    await linesHandler(req, makeRes())

    expect(mockFetch.mock.calls[0][0]).toBe(
      "http://retire/spend/statements/lines?month=2026-11&category=a+b%26c",
    )
    expect(mockFetch.mock.calls[0][1]).toMatchObject({ method: "GET" })
  })

  it.each([
    [{ month: "2026-11" }],
    [{ category: "c1" }],
    [{ month: "", category: "c1" }],
  ])(
    "should reject card lines without both month and category %o",
    async (query) => {
      const res = makeRes()
      await linesHandler(
        { ...makeReq("GET"), query } as unknown as NextApiRequest,
        res,
      )

      expect(res.status).toHaveBeenCalledWith(400)
      expect(mockFetch).not.toHaveBeenCalled()
    },
  )

  it("should list how each account is recorded, and change one", async () => {
    await accountsHandler(makeReq("GET"), makeRes())
    expect(mockFetch.mock.calls[0][0]).toBe(
      "http://retire/spend/statements/accounts",
    )

    const body = { everyLine: false }
    await accountHandler(
      Object.assign(makeReq("PUT", body), { query: { id: "a1" } }),
      makeRes(),
    )
    expect(mockFetch.mock.calls[1][0]).toBe(
      "http://retire/spend/statements/accounts/a1",
    )
    expect(mockFetch.mock.calls[1][1]).toMatchObject({
      method: "PUT",
      body: JSON.stringify(body),
    })

    const refused = makeRes()
    await accountHandler(
      Object.assign(makeReq("PUT", body), { query: { id: ".." } }),
      refused,
    )
    expect(refused.status).toHaveBeenCalledWith(400)
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })
})
