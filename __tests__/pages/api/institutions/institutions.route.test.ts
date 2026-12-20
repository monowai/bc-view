import { NextApiHandler } from "next"
import institutionsHandler from "@pages/api/institutions"
import institutionHandler from "@pages/api/institutions/[id]"
import mergeHandler from "@pages/api/institutions/[id]/merge"
import missingHandler from "@pages/api/assets/institutions/missing"
import valuationsHandler from "@pages/api/assets/valuations"
import confirmHandler from "@pages/api/assets/valuations/confirm"
import orderHandler from "@pages/api/assets/valuations/order"
import {
  makeAssetValuationsResponse,
  makeAssetsWithoutInstitutionResponse,
  makeInstitutionResponse,
  makeInstitutionsResponse,
} from "@test-fixtures/institution"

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

function makeRes(): Res {
  return {
    status: jest.fn().mockReturnThis(),
    setHeader: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    end: jest.fn(),
  }
}

const mockFetch = jest.fn()

async function call(
  handler: NextApiHandler,
  method: string,
  query: Record<string, string | string[]> = {},
  body?: unknown,
): Promise<Res> {
  const res = makeRes()
  await handler({ method, query, headers: {}, body } as never, res as never)
  return res
}

const ok = (body: unknown): unknown => ({
  status: 200,
  ok: true,
  json: () => Promise.resolve(body),
})

beforeEach(() => {
  mockFetch.mockReset()
  global.fetch = mockFetch
  jest.spyOn(console, "error").mockImplementation(() => {})
})

describe("/api/institutions", () => {
  it("lists the user's institutions from svc-data", async () => {
    mockFetch.mockResolvedValue(ok(makeInstitutionsResponse()))
    const res = await call(institutionsHandler, "GET")
    expect(mockFetch).toHaveBeenCalledWith(
      "http://data.test/institutions",
      expect.objectContaining({ method: "GET" }),
    )
    expect(res.json).toHaveBeenCalledWith(makeInstitutionsResponse())
  })

  it("forwards the country that leads the list, and nothing else", async () => {
    mockFetch.mockResolvedValue(ok(makeInstitutionsResponse()))
    await call(institutionsHandler, "GET", { country: "SG", assetId: "a1" })
    expect(mockFetch).toHaveBeenCalledWith(
      "http://data.test/institutions?country=SG",
      expect.objectContaining({ method: "GET" }),
    )
  })

  it("creates an institution from its name and country", async () => {
    mockFetch.mockResolvedValue(ok(makeInstitutionResponse()))
    const res = await call(
      institutionsHandler,
      "POST",
      {},
      { name: "A Bank", country: "SG" },
    )
    expect(mockFetch).toHaveBeenCalledWith(
      "http://data.test/institutions",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ name: "A Bank", country: "SG" }),
      }),
    )
    expect(res.json).toHaveBeenCalledWith(makeInstitutionResponse())
  })

  it("passes no country on to a create", async () => {
    mockFetch.mockResolvedValue(ok(makeInstitutionResponse()))
    await call(
      institutionsHandler,
      "POST",
      { country: "SG" },
      { name: "A Bank", country: "SG" },
    )
    expect(mockFetch).toHaveBeenCalledWith(
      "http://data.test/institutions",
      expect.objectContaining({ method: "POST" }),
    )
  })

  it("rejects other methods", async () => {
    const res = await call(institutionsHandler, "DELETE")
    expect(res.status).toHaveBeenCalledWith(405)
    expect(mockFetch).not.toHaveBeenCalled()
  })
})

describe("/api/institutions/[id]", () => {
  it("renames the institution with that id", async () => {
    mockFetch.mockResolvedValue(ok(makeInstitutionResponse({ name: "New" })))
    await call(institutionHandler, "PATCH", { id: "i1" }, { name: "New" })
    expect(mockFetch).toHaveBeenCalledWith(
      "http://data.test/institutions/i1",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ name: "New" }),
      }),
    )
  })

  it("deletes the institution with that id", async () => {
    mockFetch.mockResolvedValue(ok({}))
    await call(institutionHandler, "DELETE", { id: "i1" })
    expect(mockFetch).toHaveBeenCalledWith(
      "http://data.test/institutions/i1",
      expect.objectContaining({ method: "DELETE" }),
    )
  })

  it("refuses a path-traversing id", async () => {
    const res = await call(institutionHandler, "DELETE", { id: ".." })
    expect(mockFetch).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it("rejects GET", async () => {
    const res = await call(institutionHandler, "GET", { id: "i1" })
    expect(res.status).toHaveBeenCalledWith(405)
    expect(mockFetch).not.toHaveBeenCalled()
  })
})

describe("/api/institutions/[id]/merge", () => {
  it("merges the institution with that id into the one named", async () => {
    const target = makeInstitutionResponse({ id: "i2" })
    mockFetch.mockResolvedValue(ok(target))
    const res = await call(mergeHandler, "POST", { id: "i1" }, { into: "i2" })
    expect(mockFetch).toHaveBeenCalledWith(
      "http://data.test/institutions/i1/merge",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ into: "i2" }),
      }),
    )
    expect(res.json).toHaveBeenCalledWith(target)
  })

  it("refuses a path-traversing id", async () => {
    const res = await call(mergeHandler, "POST", { id: ".." }, { into: "i2" })
    expect(mockFetch).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it("rejects GET", async () => {
    const res = await call(mergeHandler, "GET", { id: "i1" })
    expect(res.status).toHaveBeenCalledWith(405)
    expect(mockFetch).not.toHaveBeenCalled()
  })
})

describe("/api/assets/institutions/missing", () => {
  it("reads the assets svc-data says have no institution, passing no parameter of its own", async () => {
    mockFetch.mockResolvedValue(ok(makeAssetsWithoutInstitutionResponse()))
    const res = await call(missingHandler, "GET", { owner: "someone" })
    expect(mockFetch).toHaveBeenCalledWith(
      "http://data.test/assets/institutions/missing",
      expect.objectContaining({ method: "GET" }),
    )
    expect(res.json).toHaveBeenCalledWith(
      makeAssetsWithoutInstitutionResponse(),
    )
  })

  it("rejects POST", async () => {
    const res = await call(missingHandler, "POST", {}, {})
    expect(res.status).toHaveBeenCalledWith(405)
    expect(mockFetch).not.toHaveBeenCalled()
  })
})

describe("/api/assets/valuations", () => {
  it("reads what svc-data says is due, passing no parameter of its own", async () => {
    mockFetch.mockResolvedValue(ok(makeAssetValuationsResponse()))
    const res = await call(valuationsHandler, "GET", { staleDays: "1" })
    expect(mockFetch).toHaveBeenCalledWith(
      "http://data.test/assets/valuations",
      expect.objectContaining({ method: "GET" }),
    )
    expect(res.json).toHaveBeenCalledWith(makeAssetValuationsResponse())
  })

  it("rejects POST", async () => {
    const res = await call(valuationsHandler, "POST", {}, {})
    expect(res.status).toHaveBeenCalledWith(405)
    expect(mockFetch).not.toHaveBeenCalled()
  })
})

describe("/api/assets/valuations/confirm", () => {
  it("confirms the asset ids it was sent and returns the new list", async () => {
    const confirmed = makeAssetValuationsResponse({ dueCount: 0, assets: [] })
    mockFetch.mockResolvedValue(ok(confirmed))
    const body = { assetIds: ["a1", "a2"] }
    const res = await call(confirmHandler, "POST", {}, body)
    expect(mockFetch).toHaveBeenCalledWith(
      "http://data.test/assets/valuations/confirm",
      expect.objectContaining({ method: "POST", body: JSON.stringify(body) }),
    )
    expect(res.json).toHaveBeenCalledWith(confirmed)
  })

  it("rejects GET", async () => {
    const res = await call(confirmHandler, "GET")
    expect(res.status).toHaveBeenCalledWith(405)
    expect(mockFetch).not.toHaveBeenCalled()
  })
})

describe("/api/assets/valuations/order", () => {
  it("stores the order it was sent and returns the new list", async () => {
    const ordered = makeAssetValuationsResponse()
    mockFetch.mockResolvedValue(ok(ordered))
    const body = { assetIds: ["a3", "a1"] }
    const res = await call(orderHandler, "PUT", {}, body)
    expect(mockFetch).toHaveBeenCalledWith(
      "http://data.test/assets/valuations/order",
      expect.objectContaining({ method: "PUT", body: JSON.stringify(body) }),
    )
    expect(res.json).toHaveBeenCalledWith(ordered)
  })

  it("rejects POST", async () => {
    const res = await call(orderHandler, "POST")
    expect(res.status).toHaveBeenCalledWith(405)
    expect(mockFetch).not.toHaveBeenCalled()
  })
})
