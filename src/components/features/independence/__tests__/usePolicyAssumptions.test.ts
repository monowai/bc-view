import { renderHook } from "@testing-library/react"
import {
  makeJourney as mockJourney,
  makePlan as mockPlan,
} from "@test-fixtures/independence"
import { usePolicyAssumptions } from "../usePolicyAssumptions"

let mockResolved = true
let mockLoading = false

jest.mock("../usePrimaryPlan", () => ({
  usePrimaryPlan: () => ({
    primaryPlan: mockPlan({ inflationRate: 0.03, assumptionsInherited: true }),
    journey: mockJourney({ inflationRate: 0.04 }),
    resolved: mockResolved,
  }),
}))
jest.mock("../useIndependenceSettings", () => ({
  useIndependenceSettings: () => ({
    settings: { yearOfBirth: 1980, targetIndependenceAge: 60 },
    isLoading: mockLoading,
  }),
}))

describe("usePolicyAssumptions", () => {
  beforeEach(() => {
    mockResolved = true
    mockLoading = false
  })

  it("gives the primary plan's inflation and the owner's retirement age", () => {
    const { result } = renderHook(() => usePolicyAssumptions())
    expect(result.current).toEqual({ inflationRate: 0.04, retirementAge: 60 })
  })

  it("waits for the plan and for the profile", () => {
    mockResolved = false
    expect(
      renderHook(() => usePolicyAssumptions()).result.current,
    ).toBeUndefined()
    mockResolved = true
    mockLoading = true
    expect(
      renderHook(() => usePolicyAssumptions()).result.current,
    ).toBeUndefined()
  })
})
