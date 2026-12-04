import { NextApiHandler } from "next"
import bulkHandler from "@pages/api/prices/bulk"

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

async function call(
  handler: NextApiHandler,
  method: string,
  body?: unknown,
): Promise<Res> {
  const res: Res = {
    status: jest.fn().mockReturnThis(),
    setHeader: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    end: jest.fn(),
  }
  await handler({ method, query: {}, headers: {}, body } as never, res as never)
  return res
}

const mockFetch = jest.fn()

beforeEach(() => {
  mockFetch.mockReset()
  mockFetch.mockResolvedValue({
    status: 200,
    ok: true,
    json: () => Promise.resolve({ data: {} }),
  })
  global.fetch = mockFetch
})

describe("/api/prices/bulk", () => {
  it("posts the request body to svc-data /prices/bulk", async () => {
    const request = { dates: ["today"], assets: [{ assetId: "mf-1" }] }
    await call(bulkHandler, "POST", request)
    expect(mockFetch).toHaveBeenCalledWith(
      "http://data.test/prices/bulk",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify(request),
      }),
    )
  })

  it("refuses GET", async () => {
    const res = await call(bulkHandler, "GET")
    expect(res.status).toHaveBeenCalledWith(405)
    expect(mockFetch).not.toHaveBeenCalled()
  })
})
