import { act, renderHook, waitFor } from "@testing-library/react"
import { postFxRates } from "@utils/api/client/fx"
import { forgetFxRates, useFxRate } from "../useFxRate"

jest.mock("@utils/api/client/fx", () => ({ postFxRates: jest.fn() }))
const mockPost = postFxRates as jest.Mock

const answer = (rates: Record<string, unknown>): { json: () => unknown } => ({
  json: () =>
    Promise.resolve({
      data: {
        rates: Object.fromEntries(
          Object.entries(rates).map(([pair, rate]) => [pair, { rate }]),
        ),
      },
    }),
})

const usePair = ({ from, to }: { from?: string; to?: string }): unknown =>
  useFxRate(from, to)

describe("useFxRate", () => {
  beforeEach(() => {
    forgetFxRates()
    mockPost.mockReset()
  })

  it.each([
    ["the same currency", { from: "NZD", to: "NZD" }],
    ["no currency yet", { from: "NZD", to: undefined }],
  ])("needs no lookup for %s", (_label, pair) => {
    const { result } = renderHook(usePair, { initialProps: pair })
    expect(result.current).toEqual({ rate: 1, isPending: false })
    expect(mockPost).not.toHaveBeenCalled()
  })

  it("is pending until the rate is in", async () => {
    mockPost.mockResolvedValue(answer({ "NZD:USD": 0.6 }))
    const { result } = renderHook(usePair, {
      initialProps: { from: "NZD", to: "USD" },
    })
    expect(result.current).toEqual({ rate: null, isPending: true })
    await waitFor(() =>
      expect(result.current).toEqual({ rate: 0.6, isPending: false }),
    )
  })

  it("asks once for a pair that several want at the same time", async () => {
    mockPost.mockResolvedValue(answer({ "NZD:USD": 0.6 }))
    const pair = { initialProps: { from: "NZD", to: "USD" } }
    const first = renderHook(usePair, pair)
    const second = renderHook(usePair, pair)
    const inBoth = { rate: 0.6, isPending: false }
    await waitFor(() => expect(first.result.current).toEqual(inBoth))
    await waitFor(() => expect(second.result.current).toEqual(inBoth))
    expect(mockPost).toHaveBeenCalledTimes(1)
  })

  it("never gives the rate of the pair asked for before", async () => {
    let answerSlowly: (value: unknown) => void = () => {}
    mockPost.mockResolvedValueOnce(answer({ "NZD:USD": 0.6 }))
    mockPost.mockReturnValueOnce(
      new Promise((resolve) => {
        answerSlowly = resolve
      }),
    )
    mockPost.mockResolvedValueOnce(answer({ "NZD:GBP": 0.45 }))
    const seen: unknown[] = []
    const { result, rerender } = renderHook(
      (pair: { from: string; to: string }) => {
        const rate = useFxRate(pair.from, pair.to)
        seen.push([pair.to, rate.rate])
        return rate
      },
      { initialProps: { from: "NZD", to: "USD" } },
    )
    await waitFor(() => expect(result.current.rate).toBe(0.6))

    rerender({ from: "NZD", to: "EUR" })
    expect(result.current).toEqual({ rate: null, isPending: true })
    rerender({ from: "NZD", to: "GBP" })
    await waitFor(() => expect(result.current.rate).toBe(0.45))
    // The answer to the question before the last one comes in last.
    await act(() => {
      answerSlowly(answer({ "NZD:EUR": 0.55 }))
      return Promise.resolve()
    })
    expect(result.current.rate).toBe(0.45)

    expect(seen).not.toContainEqual(["EUR", 0.6])
    expect(seen).not.toContainEqual(["GBP", 0.6])
    expect(seen).not.toContainEqual(["GBP", 0.55])
  })

  it.each([
    ["missing", {}],
    ["zero", { "NZD:USD": 0 }],
    ["negative", { "NZD:USD": -1.4 }],
    ["null", { "NZD:USD": null }],
  ])("has no rate when it is %s", async (_label, rates) => {
    mockPost.mockResolvedValue(answer(rates))
    const { result } = renderHook(usePair, {
      initialProps: { from: "NZD", to: "USD" },
    })
    await waitFor(() =>
      expect(result.current).toEqual({ rate: null, isPending: false }),
    )
  })

  it("has no rate when the lookup fails, and asks again next time", async () => {
    const logged = jest.spyOn(console, "error").mockImplementation(() => {})
    mockPost.mockRejectedValueOnce(new Error("down"))
    mockPost.mockResolvedValueOnce(answer({ "NZD:USD": 0.6 }))
    const pair = { initialProps: { from: "NZD", to: "USD" } }
    const first = renderHook(usePair, pair)
    await waitFor(() =>
      expect(first.result.current).toEqual({ rate: null, isPending: false }),
    )
    first.unmount()
    const second = renderHook(usePair, pair)
    await waitFor(() =>
      expect(second.result.current).toEqual({ rate: 0.6, isPending: false }),
    )
    logged.mockRestore()
  })
})
