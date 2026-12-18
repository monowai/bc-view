import countHandler from "@pages/api/trns/proposed/count"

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

async function get(query: Record<string, string | string[]>): Promise<Res> {
  const res: Res = {
    status: jest.fn().mockReturnThis(),
    setHeader: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    end: jest.fn(),
  }
  await countHandler(
    { method: "GET", query, headers: {} } as never,
    res as never,
  )
  return res
}

const upstreamUrl = (): string => mockFetch.mock.calls[0][0] as string

beforeEach(() => {
  mockFetch.mockReset()
  mockFetch.mockResolvedValue({
    status: 200,
    ok: true,
    json: () => Promise.resolve({ count: 3 }),
  })
  global.fetch = mockFetch
  jest.spyOn(console, "error").mockImplementation(() => {})
})

describe("/api/trns/proposed/count", () => {
  it("counts every proposed transaction by default, and answers with the count", async () => {
    const res = await get({})

    expect(upstreamUrl()).toBe("http://data.test/trns/proposed/count?scope=ALL")
    expect(res.json).toHaveBeenCalledWith({ count: 3 })
  })

  it("passes a known scope on, in upper case", async () => {
    await get({ scope: "owned" })

    expect(upstreamUrl()).toBe(
      "http://data.test/trns/proposed/count?scope=OWNED",
    )
  })

  it("falls back to every scope for one it does not know", async () => {
    await get({ scope: "../admin" })

    expect(upstreamUrl()).toBe("http://data.test/trns/proposed/count?scope=ALL")
  })

  it("leaves payslip legs out when asked to", async () => {
    await get({ excludeProvider: "PAYSLIP" })

    expect(upstreamUrl()).toBe(
      "http://data.test/trns/proposed/count?scope=ALL&excludeProvider=PAYSLIP",
    )
  })

  it("drops a provider it does not know, and any other parameter", async () => {
    await get({ excludeProvider: "X&scope=MANAGED", limit: "5" })

    expect(upstreamUrl()).toBe("http://data.test/trns/proposed/count?scope=ALL")
  })
})
