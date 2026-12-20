import {
  createInstitution,
  deleteInstitution,
  fetchInstitutions,
  fetchMissingInstitutions,
  institutionsKey,
  institutionsKeyFor,
  mergeInstitution,
  missingInstitutionsKey,
  updateInstitution,
} from "@utils/api/client/institutions"
import {
  confirmValuations,
  orderValuations,
  fetchValuations,
  valuationsKey,
} from "@utils/api/client/valuations"
import { ApiError } from "@utils/api/client/request"
import {
  makeAssetValuations,
  makeAssetValuationsResponse,
  makeAssetsWithoutInstitution,
  makeAssetsWithoutInstitutionResponse,
  makeInstitution,
  makeInstitutionResponse,
  makeInstitutionsResponse,
} from "@test-fixtures/institution"

const fetchMock = jest.fn()

const reply = (status: number, body: unknown): unknown => ({
  ok: status < 400,
  status,
  json: () => Promise.resolve(body),
})

beforeEach(() => {
  fetchMock.mockReset()
  global.fetch = fetchMock as unknown as typeof fetch
})

describe("institutions client", () => {
  it("lists institutions out of the data envelope", async () => {
    fetchMock.mockResolvedValue(reply(200, makeInstitutionsResponse()))
    await expect(fetchInstitutions(institutionsKey)).resolves.toEqual([
      makeInstitution(),
    ])
    expect(fetchMock).toHaveBeenCalledWith(institutionsKey)
  })

  it("asks for the list with a country first under a key of its own", async () => {
    fetchMock.mockResolvedValue(reply(200, makeInstitutionsResponse()))
    const key = institutionsKeyFor("SG")
    expect(key).toBe("/api/institutions?country=SG")
    expect(institutionsKeyFor(undefined)).toBe(institutionsKey)
    expect(institutionsKeyFor(null)).toBe(institutionsKey)
    await fetchInstitutions(key)
    expect(fetchMock).toHaveBeenCalledWith("/api/institutions?country=SG")
  })

  it("creates one by name and country and returns it", async () => {
    fetchMock.mockResolvedValue(reply(200, makeInstitutionResponse()))
    await expect(createInstitution("Example Bank", "SG")).resolves.toEqual(
      makeInstitution(),
    )
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("/api/institutions")
    expect(init.method).toBe("POST")
    expect(JSON.parse(init.body)).toEqual({
      name: "Example Bank",
      country: "SG",
      shared: false,
    })
  })

  it("asks for a shared one when told to", async () => {
    fetchMock.mockResolvedValue(
      reply(201, makeInstitutionResponse({ shared: true })),
    )
    await createInstitution("Example Bank", "GB", true)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      name: "Example Bank",
      country: "GB",
      shared: true,
    })
  })

  it("merges one into another, and returns the one that is left", async () => {
    fetchMock.mockResolvedValue(
      reply(200, makeInstitutionResponse({ id: "i2" })),
    )
    await expect(mergeInstitution("a/b", "i2")).resolves.toEqual(
      makeInstitution({ id: "i2" }),
    )
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("/api/institutions/a%2Fb/merge")
    expect(init.method).toBe("POST")
    expect(JSON.parse(init.body)).toEqual({ into: "i2" })
  })

  it("reads the assets with no institution out of the data envelope", async () => {
    fetchMock.mockResolvedValue(
      reply(200, makeAssetsWithoutInstitutionResponse()),
    )
    await expect(fetchMissingInstitutions()).resolves.toEqual(
      makeAssetsWithoutInstitution(),
    )
    expect(fetchMock).toHaveBeenCalledWith(missingInstitutionsKey)
    expect(missingInstitutionsKey).toBe("/api/assets/institutions/missing")
  })

  it("changes its name and country, encoding its id into the path", async () => {
    fetchMock.mockResolvedValue(
      reply(200, makeInstitutionResponse({ id: "a/b", name: "New" })),
    )
    await updateInstitution("a/b", { name: "New", country: "GB" })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("/api/institutions/a%2Fb")
    expect(init.method).toBe("PATCH")
    expect(JSON.parse(init.body)).toEqual({ name: "New", country: "GB" })
  })

  it("deletes one", async () => {
    fetchMock.mockResolvedValue(reply(200, {}))
    await expect(deleteInstitution("i1")).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledWith("/api/institutions/i1", {
      method: "DELETE",
    })
  })

  it("throws the server's reason and status when a call fails", async () => {
    fetchMock.mockResolvedValue(reply(409, { message: "Name already used" }))
    const failure = await createInstitution("Example Bank", "SG").catch(
      (e) => e,
    )
    expect(failure).toBeInstanceOf(ApiError)
    expect(failure.status).toBe(409)
    expect(failure.message).toBe("Name already used")
  })

  it("throws its own wording when a failed delete gives no reason", async () => {
    fetchMock.mockResolvedValue(reply(500, {}))
    await expect(deleteInstitution("i1")).rejects.toThrow(
      "Failed to delete the institution",
    )
  })

  it("treats a reply with no data as a failure, not as no institutions", async () => {
    fetchMock.mockResolvedValue(reply(200, {}))
    await expect(fetchInstitutions(institutionsKey)).rejects.toBeInstanceOf(
      ApiError,
    )
  })
})

describe("valuations client", () => {
  it("reads the valuations out of the data envelope", async () => {
    fetchMock.mockResolvedValue(reply(200, makeAssetValuationsResponse()))
    await expect(fetchValuations()).resolves.toEqual(makeAssetValuations())
    expect(fetchMock).toHaveBeenCalledWith(valuationsKey)
    expect(valuationsKey).toBe("/api/assets/valuations")
  })

  it("confirms asset ids and returns the list svc-data sends back", async () => {
    const after = makeAssetValuationsResponse({ dueCount: 0 })
    fetchMock.mockResolvedValue(reply(200, after))
    await expect(confirmValuations(["a1", "a2"])).resolves.toEqual(after.data)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("/api/assets/valuations/confirm")
    expect(init.method).toBe("POST")
    expect(JSON.parse(init.body)).toEqual({ assetIds: ["a1", "a2"] })
  })

  it("stores one institution's order and returns the list svc-data sends back", async () => {
    const after = makeAssetValuationsResponse()
    fetchMock.mockResolvedValue(reply(200, after))
    await expect(orderValuations(["a3", "a1"])).resolves.toEqual(after.data)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("/api/assets/valuations/order")
    expect(init.method).toBe("PUT")
    expect(JSON.parse(init.body)).toEqual({ assetIds: ["a3", "a1"] })
  })

  it("throws when the read fails, so a page never shows it as nothing due", async () => {
    fetchMock.mockResolvedValue(reply(503, { error: "svc-data is down" }))
    const failure = await fetchValuations().catch((e) => e)
    expect(failure).toBeInstanceOf(ApiError)
    expect(failure.status).toBe(503)
    expect(failure.message).toBe("svc-data is down")
  })
})
