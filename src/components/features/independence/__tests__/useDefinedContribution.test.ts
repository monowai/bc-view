import { renderHook } from "@testing-library/react"
import useSwr from "swr"
import { useDefinedContribution } from "../useDefinedContribution"

jest.mock("swr", () => ({ __esModule: true, default: jest.fn() }))
const mockUseSwr = useSwr as jest.Mock

describe("useDefinedContribution", () => {
  beforeEach(() => {
    mockUseSwr.mockReset()
    mockUseSwr.mockReturnValue({ data: undefined, isLoading: false })
  })

  it("asks svc-retire for the estimate without an age: the server takes the owner's", () => {
    renderHook(() => useDefinedContribution(6000, "SGD"))

    expect(mockUseSwr.mock.calls[0][0]).toBe(
      "/api/independence/projection/defined-contribution?salary=6000&currency=SGD",
    )
  })

  it("asks for nothing without a salary", () => {
    renderHook(() => useDefinedContribution(0, "SGD"))

    expect(mockUseSwr.mock.calls[0][0]).toBeNull()
  })
})
