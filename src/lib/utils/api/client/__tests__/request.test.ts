import {
  ApiError,
  dataOrThrow,
  jsonInit,
  readServerMessage,
  throwIfFailed,
} from "@utils/api/client/request"

function response(status: number, body: unknown): Response {
  return {
    ok: status < 400,
    status,
    json: () =>
      body === undefined
        ? Promise.reject(new SyntaxError("Unexpected end of JSON input"))
        : Promise.resolve(body),
  } as unknown as Response
}

describe("readServerMessage", () => {
  it("prefers the BFF's message, then error", async () => {
    await expect(
      readServerMessage(response(400, { message: "m", error: "e" })),
    ).resolves.toBe("m")
    await expect(
      readServerMessage(response(400, { error: "e" })),
    ).resolves.toBe("e")
  })

  it("is undefined when the body says nothing or is not JSON", async () => {
    await expect(readServerMessage(response(500, {}))).resolves.toBeUndefined()
    await expect(
      readServerMessage(response(500, undefined)),
    ).resolves.toBeUndefined()
  })
})

describe("jsonInit", () => {
  it("serialises the body with a JSON content type", () => {
    expect(jsonInit("PATCH", { a: 1 })).toEqual({
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: '{"a":1}',
    })
  })
})

describe("ApiError", () => {
  it("keeps the HTTP status", () => {
    const err = new ApiError(409, "conflict")
    expect(err).toBeInstanceOf(Error)
    expect(err.status).toBe(409)
    expect(err.message).toBe("conflict")
  })
})

describe("throwIfFailed", () => {
  it("keeps the server's reason and its code", async () => {
    await expect(
      throwIfFailed(response(400, { message: "m", code: "NO_AGE" }), "broken"),
    ).rejects.toMatchObject({ status: 400, message: "m", code: "NO_AGE" })
  })

  it("falls back when the body says nothing", async () => {
    const err = await throwIfFailed(response(500, undefined), "broken").catch(
      (e: unknown) => e,
    )
    expect(err).toEqual(new ApiError(500, "broken"))
    expect((err as ApiError).code).toBeUndefined()
  })
})

describe("dataOrThrow", () => {
  it("returns the envelope's data", async () => {
    await expect(
      dataOrThrow(response(200, { data: { id: "a" } }), "broken"),
    ).resolves.toEqual({ id: "a" })
  })

  it("throws ApiError when a success reply has no data", async () => {
    await expect(
      dataOrThrow(response(200, { data: null }), "broken"),
    ).rejects.toEqual(new ApiError(200, "broken"))
  })

  it("throws ApiError, not a parse error, when a success body is not JSON", async () => {
    const err = await dataOrThrow(response(200, undefined), "broken").catch(
      (e: unknown) => e,
    )
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).message).toBe("broken")
  })
})
