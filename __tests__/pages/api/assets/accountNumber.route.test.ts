import { NextApiHandler } from "next"
import numbersHandler from "@pages/api/assets/account-numbers"
import numberHandler from "@pages/api/assets/[id]/account-number"

jest.mock("@lib/auth0", () => ({
  auth0: {
    getSession: jest.fn().mockResolvedValue({ user: { sub: "u" } }),
    getAccessToken: jest.fn().mockResolvedValue({ token: "t" }),
  },
}))
jest.mock("@utils/api/fetchHelper", () => ({
  requestInit: (_token: string, method: string) => ({ method }),
}))
jest.mock("@utils/api/bcConfig", () => ({
  getDataUrl: (path = "") => `http://data.test${path}`,
}))

const mockFetch = jest.fn()

async function call(
  handler: NextApiHandler,
  method: string,
  query: Record<string, string> = {},
  body?: unknown,
): Promise<Record<string, jest.Mock>> {
  const res = {
    status: jest.fn().mockReturnThis(),
    setHeader: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    end: jest.fn(),
  }
  await handler({ method, query, headers: {}, body } as never, res as never)
  return res
}

beforeEach(() => {
  mockFetch.mockReset()
  global.fetch = mockFetch
  jest.spyOn(console, "error").mockImplementation(() => {})
})

describe("account numbers", () => {
  it("are read from svc-data", async () => {
    const body = { data: { a1: "000-123456-7" } }
    mockFetch.mockResolvedValue({
      status: 200,
      ok: true,
      json: () => Promise.resolve(body),
    })
    const res = await call(numbersHandler, "GET")

    expect(mockFetch).toHaveBeenCalledWith(
      "http://data.test/assets/account-numbers",
      { method: "GET" },
    )
    expect(res.json).toHaveBeenCalledWith(body)
  })

  it("are saved for one account", async () => {
    mockFetch.mockResolvedValue({ status: 204, ok: true })
    const body = { accountNumber: "000-123456-7" }
    const res = await call(numberHandler, "PUT", { id: "a1" }, body)

    expect(mockFetch).toHaveBeenCalledWith(
      "http://data.test/assets/a1/account-number",
      { method: "PUT", body: JSON.stringify(body) },
    )
    expect(res.status).toHaveBeenCalledWith(204)
  })

  it("are saved for no path but an account's", async () => {
    const res = await call(numberHandler, "PUT", { id: "../a1" }, {})

    expect(res.status).toHaveBeenCalledWith(400)
    expect(mockFetch).not.toHaveBeenCalled()
  })
})
