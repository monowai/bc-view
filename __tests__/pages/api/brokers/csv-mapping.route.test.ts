import handler from "@pages/api/brokers/csv-mapping"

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
  getAgentUrl: (path = "") => `http://agent.test${path}`,
}))

interface Res {
  status: jest.Mock
  setHeader: jest.Mock
  json: jest.Mock
  end: jest.Mock
}

function makeRes(): Res {
  return {
    status: jest.fn().mockReturnThis(),
    setHeader: jest.fn().mockReturnThis(),
    json: jest.fn(),
    end: jest.fn(),
  }
}

const mockFetch = jest.fn()

const headers = ["Trade Date", "Action", "Symbol", "Shares"]
const samples = [["03/02/2024", "Bought", "AAPL", "10"]]

async function post(body: unknown, method = "POST"): Promise<Res> {
  const res = makeRes()
  await handler({ method, body, headers: {} } as never, res as never)
  return res
}

function reply(status: number, body: unknown): unknown {
  return {
    ok: status < 400,
    status,
    statusText: "x",
    url: "http://agent.test/agent/csv-mapping",
    headers: { get: () => "application/json" },
    text: () => Promise.resolve(JSON.stringify(body)),
    json: () => Promise.resolve(body),
  }
}

beforeEach(() => {
  mockFetch.mockReset()
  global.fetch = mockFetch
  jest.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe("POST /api/brokers/csv-mapping", () => {
  it("relays the header row and samples to svc-agent and returns its mapping", async () => {
    const mapping = {
      columns: ["Date", "Type", "Code", "Quantity"],
      typeValues: { Bought: "BUY" },
      dateFormat: "DD/MM/YYYY",
      market: "US",
    }
    mockFetch.mockResolvedValue(reply(200, { data: mapping }))

    const res = await post({ headers, samples })

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ data: mapping })
    const [url, init] = mockFetch.mock.calls[0]
    expect(url).toBe("http://agent.test/agent/csv-mapping")
    expect(init.method).toBe("POST")
    expect(JSON.parse(init.body)).toEqual({ headers, samples })
  })

  it("keeps the gateway out of this route", async () => {
    mockFetch.mockResolvedValue(reply(200, { data: {} }))

    await post({ headers, samples })

    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(mockFetch.mock.calls[0][0]).not.toContain("chat/completions")
  })

  it("passes a svc-agent refusal through with its status", async () => {
    mockFetch.mockResolvedValue(
      reply(502, { code: "could-not-suggest", message: "Could not suggest" }),
    )

    const res = await post({ headers, samples })

    expect(res.status).toHaveBeenCalledWith(502)
  })

  it("passes an AI quota refusal through with its status", async () => {
    mockFetch.mockResolvedValue(reply(429, { code: "ai-quota", message: "q" }))

    const res = await post({ headers, samples })

    expect(res.status).toHaveBeenCalledWith(429)
  })

  it("allows POST only", async () => {
    const res = await post({ headers, samples }, "GET")

    expect(res.status).toHaveBeenCalledWith(405)
    expect(mockFetch).not.toHaveBeenCalled()
  })
})
