import { act, renderHook, waitFor } from "@testing-library/react"
import React from "react"
import { SWRConfig } from "swr"
import { useAccountNumbers } from "../useAccountNumbers"

const wrapper = ({
  children,
}: {
  children: React.ReactNode
}): React.ReactElement => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
    {children}
  </SWRConfig>
)

describe("useAccountNumbers", () => {
  let kept: Record<string, string>

  beforeEach(() => {
    kept = { a1: "000-123456-7", a2: "000-000000-1" }
    global.fetch = jest.fn((url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const id = url.split("/")[3]
        const { accountNumber } = JSON.parse(init.body as string)
        kept = { ...kept, [id]: accountNumber }
        if (!accountNumber) delete kept[id]
        return Promise.resolve({ ok: true, status: 204 })
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ data: kept }),
      })
    }) as jest.Mock
  })

  it("keeps a number without its outer spaces", async () => {
    const { result } = renderHook(() => useAccountNumbers(true), { wrapper })
    await waitFor(() => expect(result.current.numbers).toEqual(kept))

    await act(() => result.current.save("a1", " 000-999999-9 "))

    expect(kept.a1).toBe("000-999999-9")
    expect(result.current.numbers).toEqual(kept)
  })

  it("has no number for an account once it is taken off", async () => {
    const { result } = renderHook(() => useAccountNumbers(true), { wrapper })
    await waitFor(() => expect(result.current.numbers).toEqual(kept))
    // The read that follows the save is still out.
    const read = global.fetch as jest.Mock
    const answer = read.getMockImplementation()!
    read.mockImplementation((url: string, init?: RequestInit) =>
      init?.method === "PUT" ? answer(url, init) : new Promise(() => {}),
    )

    await act(() => result.current.save("a1", " "))

    expect(result.current.numbers).toEqual({ a2: "000-000000-1" })
  })
})
