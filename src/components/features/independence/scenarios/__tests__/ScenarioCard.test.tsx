import React from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import type { WorkScenario } from "types/independence"
import ScenarioCard from "../ScenarioCard"

jest.mock("@hooks/usePrivacyMode", () => ({
  usePrivacyMode: () => ({ hideValues: false }),
}))

const scenario = (overrides: Partial<WorkScenario> = {}): WorkScenario =>
  ({
    id: "s1",
    ownerId: "u1",
    name: "Working - SGD",
    currency: "SGD",
    isCurrent: false,
    computedMonthlyContribution: 0,
    workingIncomeMonthly: 0,
    workingExpensesMonthly: 0,
    taxesMonthly: 0,
    investmentAllocationPercent: 0,
    createdDate: "2026-01-01",
    updatedDate: "2026-01-01",
    ...overrides,
  }) as WorkScenario

const renderCard = (
  s: WorkScenario,
  usedByPlan = false,
  onUse?: (scenario: WorkScenario) => void,
): HTMLElement | null => {
  const { container } = render(
    <ScenarioCard
      scenario={s}
      usedByPlan={usedByPlan}
      onUse={onUse}
      onEdit={jest.fn()}
      onDelete={jest.fn()}
      onSetCurrent={jest.fn()}
    />,
  )
  return container.firstElementChild as HTMLElement
}

describe("ScenarioCard — which scenario this plan runs on", () => {
  it("outlines and labels the scenario this plan uses", () => {
    const card = renderCard(scenario({ isCurrent: true }), true)
    expect(card?.className).toContain("ring-independence-500")
    expect(screen.getByText("In this plan")).toBeInTheDocument()
    expect(screen.queryByText("Current")).not.toBeInTheDocument()
  })

  it("marks the current scenario when the plan runs on another", () => {
    const card = renderCard(scenario({ isCurrent: true }), false)
    expect(card?.className).not.toContain("ring-independence-500")
    expect(screen.getByText("Current")).toBeInTheDocument()
    expect(screen.queryByText("In this plan")).not.toBeInTheDocument()
  })

  it("offers to use a scenario the plan does not run on", () => {
    const onUse = jest.fn()
    const s = scenario()
    renderCard(s, false, onUse)
    fireEvent.click(screen.getByRole("button", { name: "Use in this plan" }))
    expect(onUse).toHaveBeenCalledWith(s)
  })

  it("offers nothing on the scenario already in use", () => {
    renderCard(scenario(), true, jest.fn())
    expect(
      screen.queryByRole("button", { name: "Use in this plan" }),
    ).not.toBeInTheDocument()
  })
})
