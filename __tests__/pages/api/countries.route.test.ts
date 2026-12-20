import { NextApiHandler } from "next"
import countriesHandler from "@pages/api/countries"
import { makeCountriesResponse } from "@test-fixtures/country"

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

interface Res {
  status: jest.Mock
  setHeader: jest.Mock
  json: jest.Mock
  end: jest.Mock
}

const mockFetch = jest.fn()

async function call(
  handler: NextApiHandler,
  method: string,
  query: Record<string, string> = {},
): Promise<Res> {
  const res: Res = {
    status: jest.fn().mockReturnThis(),
    setHeader: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    end: jest.fn(),
  }
  await handler({ method, query, headers: {} } as never, res as never)
  return res
}

beforeEach(() => {
  mockFetch.mockReset()
  global.fetch = mockFetch
  jest.spyOn(console, "error").mockImplementation(() => {})
})

describe("/api/countries", () => {
  it("lists svc-data's countries, in its order, passing no parameter of its own", async () => {
    mockFetch.mockResolvedValue({
      status: 200,
      ok: true,
      json: () => Promise.resolve(makeCountriesResponse()),
    })
    const res = await call(countriesHandler, "GET", { continent: "Asia" })
    expect(mockFetch).toHaveBeenCalledWith(
      "http://data.test/countries",
      expect.objectContaining({ method: "GET" }),
    )
    expect(res.json).toHaveBeenCalledWith(makeCountriesResponse())
  })

  it("rejects other methods", async () => {
    const res = await call(countriesHandler, "POST")
    expect(res.status).toHaveBeenCalledWith(405)
    expect(mockFetch).not.toHaveBeenCalled()
  })
})
