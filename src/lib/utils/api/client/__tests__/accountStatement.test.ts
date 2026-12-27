import {
  ACCOUNT_CHECK_FAILED,
  previewAccountStatement,
  readBankStatement,
} from "@utils/api/client/accountStatement"

const answer = (status: number, body: unknown): Promise<Response> =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body),
  } as Response)

describe("previewAccountStatement", () => {
  it("fails on an answer that holds no preview", async () => {
    global.fetch = jest.fn(() => answer(200, {}))

    await expect(
      previewAccountStatement({
        portfolioId: "p1",
        cashAssetId: "c1",
        currency: "SGD",
        lines: [],
      }),
    ).rejects.toThrow(ACCOUNT_CHECK_FAILED)
  })
})

describe("readBankStatement", () => {
  afterEach(() => jest.useRealTimers())

  it("leaves nothing listening on the signal once the read is done", async () => {
    jest.useFakeTimers()
    const answers = [
      answer(202, { id: "r1" }),
      answer(202, { id: "r1" }),
      answer(200, { accounts: [] }),
    ]
    global.fetch = jest.fn(() => answers.shift()!)
    const { signal } = new AbortController()
    const added = jest.spyOn(signal, "addEventListener")
    const removed = jest.spyOn(signal, "removeEventListener")

    const read = readBankStatement(new File(["x"], "b.pdf"), [], signal)
    await jest.advanceTimersByTimeAsync(4000)

    expect((await read).status).toBe(200)
    expect(added).toHaveBeenCalledTimes(2)
    expect(removed.mock.calls).toEqual(added.mock.calls)
  })
})
