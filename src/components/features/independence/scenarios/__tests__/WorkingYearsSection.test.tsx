import React from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import type { WorkScenario } from "types/independence"
import WorkingYearsSection from "../WorkingYearsSection"

const setCompositeWorkScenarioId = jest.fn()

jest.mock("../../composite/CompositeProjectionContext", () => ({
  useCompositeProjectionContext: () => ({
    plans: [],
    compositeWorkScenarioId: "pinned",
    setCompositeWorkScenarioId,
  }),
}))

jest.mock("../ScenarioList", () => ({
  __esModule: true,
  default: ({ onUse }: { onUse: (s: WorkScenario) => void }) => (
    <>
      <button
        onClick={() => onUse({ id: "other", isCurrent: false } as WorkScenario)}
      >
        use other
      </button>
      <button
        onClick={() => onUse({ id: "cur", isCurrent: true } as WorkScenario)}
      >
        use current
      </button>
    </>
  ),
}))

describe("WorkingYearsSection", () => {
  beforeEach(() => setCompositeWorkScenarioId.mockClear())

  it("names the scenario the owner chose for this plan", () => {
    render(<WorkingYearsSection />)
    fireEvent.click(screen.getByText("use other"))
    expect(setCompositeWorkScenarioId).toHaveBeenCalledWith("other")
  })

  it("follows whichever is current when the current scenario is chosen", () => {
    render(<WorkingYearsSection />)
    fireEvent.click(screen.getByText("use current"))
    expect(setCompositeWorkScenarioId).toHaveBeenCalledWith(undefined)
  })
})
