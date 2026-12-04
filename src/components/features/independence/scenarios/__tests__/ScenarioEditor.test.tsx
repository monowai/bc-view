import React from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import ScenarioEditor from "../ScenarioEditor"
import { WorkScenario } from "types/independence"

jest.mock("@components/features/independence/useIndependenceSettings", () => ({
  useIndependenceSettings: () => ({ settings: undefined }),
}))

// ScenarioContributions fetches the user's pension assets via SWR; stub it so
// the editor renders standalone.
jest.mock("swr", () => ({
  __esModule: true,
  default: () => ({ data: undefined, error: undefined, mutate: jest.fn() }),
  mutate: jest.fn(),
}))

// The category editor reports back whether the work plan has categories and
// when one changed; drive both from buttons.
jest.mock(
  "@components/features/independence/scenarios/ScenarioExpenses",
  () => ({
    __esModule: true,
    default: (props: {
      onCategorisedChange: (categorised: boolean) => void
      onChanged: () => void
    }) => (
      <>
        <button onClick={() => props.onCategorisedChange(true)}>
          categorise
        </button>
        <button onClick={() => props.onChanged()}>changed</button>
      </>
    ),
  }),
)

const scenario: WorkScenario = {
  id: "ws1",
  ownerId: "u1",
  name: "My Job",
  isCurrent: true,
  workingIncomeMonthly: 7500,
  workingExpensesMonthly: 5100,
  taxesMonthly: 700,
  bonusMonthly: 300,
  investmentAllocationPercent: 0.8,
  currency: "SGD",
  createdDate: "2026-01-01",
  updatedDate: "2026-01-01",
  computedMonthlyContribution: 1460,
}

const noop = async (): Promise<void> => {}

describe("ScenarioEditor", () => {
  it("hydrates the form from the scenario on first open (not zeros)", () => {
    render(
      <ScenarioEditor scenario={scenario} onSave={noop} onClose={() => {}} />,
    )
    expect(screen.getByDisplayValue("7500")).toBeInTheDocument()
    expect(screen.getByDisplayValue("5100")).toBeInTheDocument()
    expect(screen.getByDisplayValue("700")).toBeInTheDocument()
    expect(screen.getByDisplayValue("300")).toBeInTheDocument()
    // allocation stored as fraction, edited as percent
    expect(screen.getByDisplayValue("80")).toBeInTheDocument()
  })

  it("labels the income as gross and says compulsory contributions come off", () => {
    render(
      <ScenarioEditor scenario={scenario} onSave={noop} onClose={() => {}} />,
    )
    expect(screen.getByText("Gross Monthly Income")).toBeInTheDocument()
    expect(
      screen.getByText(/compulsory pension contributions/),
    ).toBeInTheDocument()
  })

  it("renders Currency as a dropdown set to the scenario currency", () => {
    render(
      <ScenarioEditor scenario={scenario} onSave={noop} onClose={() => {}} />,
    )
    const currency = screen.getByRole("combobox", { name: /currency/i })
    expect(currency).toHaveValue("SGD")
  })

  it("defaults a new scenario currency to the supplied plan currency", () => {
    render(
      <ScenarioEditor
        scenario={null}
        defaultCurrency="SGD"
        onSave={noop}
        onClose={() => {}}
      />,
    )
    const currency = screen.getByRole("combobox", { name: /currency/i })
    expect(currency).toHaveValue("SGD")
  })

  it("shows Monthly Expenses as the categories' total once there are any", () => {
    render(
      <ScenarioEditor scenario={scenario} onSave={noop} onClose={() => {}} />,
    )
    const expenses = screen.getByLabelText("Monthly Expenses")
    expect(expenses).not.toHaveAttribute("readonly")

    fireEvent.click(screen.getByText("categorise"))

    expect(expenses).toHaveAttribute("readonly")
    expect(screen.getByText(/From categories/)).toBeInTheDocument()
  })

  it("re-reads the server's total after a category changes", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            data: { scenario: { ...scenario, workingExpensesMonthly: 650 } },
          }),
      }),
    ) as jest.Mock
    render(
      <ScenarioEditor scenario={scenario} onSave={noop} onClose={() => {}} />,
    )

    fireEvent.click(screen.getByText("changed"))

    expect(await screen.findByDisplayValue("650")).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/independence/work-scenarios/ws1",
    )
  })

  it("says so when the server's total cannot be re-read", async () => {
    global.fetch = jest.fn(() =>
      Promise.reject(new Error("offline")),
    ) as jest.Mock
    render(
      <ScenarioEditor scenario={scenario} onSave={noop} onClose={() => {}} />,
    )

    fireEvent.click(screen.getByText("changed"))

    expect(
      await screen.findByText(/Monthly Expenses could not be refreshed/),
    ).toBeInTheDocument()
  })

  it("says so when the server refuses to return the total", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok: false, status: 500 }),
    ) as jest.Mock
    render(
      <ScenarioEditor scenario={scenario} onSave={noop} onClose={() => {}} />,
    )

    fireEvent.click(screen.getByText("changed"))

    expect(
      await screen.findByText(/Monthly Expenses could not be refreshed/),
    ).toBeInTheDocument()
  })

  it("keeps Expenses and Pensions on their own tabs", () => {
    render(
      <ScenarioEditor scenario={scenario} onSave={noop} onClose={() => {}} />,
    )
    expect(screen.getByRole("tab", { name: "Details" })).toHaveAttribute(
      "aria-selected",
      "true",
    )
    expect(screen.getByRole("tabpanel")).toHaveAttribute(
      "id",
      "scenario-panel-details",
    )

    fireEvent.click(screen.getByRole("tab", { name: "Expenses" }))

    expect(screen.getByRole("tabpanel")).toHaveAttribute(
      "id",
      "scenario-panel-expenses",
    )
    expect(screen.queryByLabelText("Monthly Expenses")).not.toBeVisible()
  })

  it("opens the Expenses tab from Set by category", () => {
    render(
      <ScenarioEditor scenario={scenario} onSave={noop} onClose={() => {}} />,
    )
    fireEvent.click(screen.getByRole("button", { name: "Set by category" }))
    expect(screen.getByRole("tab", { name: "Expenses" })).toHaveAttribute(
      "aria-selected",
      "true",
    )
  })

  it("asks a new work plan to be saved before it takes categories", () => {
    render(<ScenarioEditor scenario={null} onSave={noop} onClose={() => {}} />)
    expect(
      screen.getByText("Save first to set it by category"),
    ).toBeInTheDocument()
    expect(screen.queryByText("categorise")).not.toBeInTheDocument()
    expect(screen.getByRole("tab", { name: "Expenses" })).toBeDisabled()
  })
})
