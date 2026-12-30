import { act, renderHook } from "@testing-library/react"
import { usePropertyChoice } from "../usePropertyChoice"

interface Props {
  owner: string
  stored: boolean | undefined
}

const render = (
  props: Props,
  save?: (neverSell: boolean) => Promise<unknown>,
): ReturnType<typeof renderHook<ReturnType<typeof usePropertyChoice>, Props>> =>
  renderHook((p: Props) => usePropertyChoice({ ...p, save }), {
    initialProps: props,
  })

/** Lets the save a change starts come back before the next look. */
const change = (make: () => void): Promise<void> =>
  act(() => {
    make()
    return Promise.resolve()
  })

describe("usePropertyChoice", () => {
  it("shows the stored choice", () => {
    const { result } = render({ owner: "j1", stored: true })
    expect(result.current.neverSell).toBe(true)
  })

  it("shows a change at once and stores it, unticking too", async () => {
    const save = jest.fn().mockResolvedValue({})
    const { result, rerender } = render({ owner: "j1", stored: true }, save)

    await change(() => result.current.setNeverSell(false))
    expect(save).toHaveBeenCalledWith(false)
    expect(result.current.neverSell).toBe(false)

    rerender({ owner: "j1", stored: false })
    expect(result.current.neverSell).toBe(false)
  })

  it("may be sold where nothing is stored, and still takes a change", async () => {
    const { result } = render({ owner: "j1", stored: undefined })
    expect(result.current.neverSell).toBe(false)

    await change(() => result.current.setNeverSell(true))
    expect(result.current.neverSell).toBe(true)
  })

  it("does not carry a choice over to another journey", async () => {
    const { result, rerender } = render({ owner: "j1", stored: false })
    await change(() => result.current.setNeverSell(true))
    rerender({ owner: "j2", stored: false })
    expect(result.current.neverSell).toBe(false)
  })

  it("owns up when the choice could not be saved", async () => {
    const save = jest.fn().mockRejectedValue(new Error("no"))
    const { result } = render({ owner: "j1", stored: false }, save)
    await change(() => result.current.setNeverSell(true))
    expect(result.current.saveFailed).toBe(true)
    expect(result.current.isSaving).toBe(false)
  })
})
