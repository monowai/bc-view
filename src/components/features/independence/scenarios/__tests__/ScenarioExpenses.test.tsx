import React from "react"
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react"
import "@testing-library/jest-dom"
import ScenarioExpenses from "@components/features/independence/scenarios/ScenarioExpenses"

let scenarioExpenses: unknown[] = []

jest.mock("swr", () => ({
  __esModule: true,
  default: (key: string) => {
    if (key === "/api/independence/categories") {
      return {
        data: {
          data: [
            { id: "food", ownerId: "SYSTEM", name: "Food", sortOrder: 1 },
            { id: "housing", ownerId: "SYSTEM", name: "Housing", sortOrder: 0 },
            { id: "mine", ownerId: "owner-1", name: "Not shown", sortOrder: 2 },
          ],
        },
        mutate: jest.fn(),
      }
    }
    return { data: scenarioExpenses, mutate: jest.fn() }
  },
}))

const food = {
  id: "e1",
  planId: "",
  categoryLabelId: "food",
  categoryName: "Food",
  monthlyAmount: 500,
  currency: "SGD",
  sortOrder: 1,
}

const renderExpenses = (
  onChanged = jest.fn(),
  onCategorisedChange = jest.fn(),
): void => {
  render(
    <ScenarioExpenses
      scenarioId="s1"
      currency="SGD"
      onCategorisedChange={onCategorisedChange}
      onChanged={onChanged}
      total={500}
    />,
  )
}

describe("ScenarioExpenses", () => {
  beforeEach(() => {
    scenarioExpenses = []
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve([]) }),
    ) as jest.Mock
  })

  afterEach(() => jest.restoreAllMocks())

  it("lists the system categories in their order, plus the work plan's own", () => {
    scenarioExpenses = [
      { ...food, id: "e2", categoryLabelId: "custom-1", categoryName: "Gym" },
    ]
    renderExpenses()

    const labels = screen
      .getAllByRole("spinbutton")
      .map((input) => input.getAttribute("aria-label"))
    expect(labels).toEqual([
      "Monthly Housing",
      "Monthly Food",
      "Monthly Gym",
      "New category monthly amount",
    ])
    expect(screen.queryByText("Not shown")).not.toBeInTheDocument()
  })

  it("adds a WORKING expense when a figure is entered for a new category", async () => {
    const onChanged = jest.fn()
    renderExpenses(onChanged)

    const input = screen.getByLabelText("Monthly Food")
    fireEvent.change(input, { target: { value: "300" } })
    fireEvent.blur(input)

    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/independence/work-scenarios/s1/expenses",
      expect.objectContaining({ method: "POST" }),
    )
    const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body)
    expect(body).toMatchObject({
      categoryLabelId: "food",
      categoryName: "Food",
      monthlyAmount: 300,
      currency: "SGD",
      expensePhase: "WORKING",
    })
  })

  it("updates a category that already has a figure", async () => {
    scenarioExpenses = [food]
    renderExpenses()

    const input = screen.getByLabelText("Monthly Food")
    expect(input).toHaveValue(500)
    fireEvent.change(input, { target: { value: "650" } })
    fireEvent.blur(input)

    await waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/independence/work-scenarios/s1/expenses/e1",
        expect.objectContaining({ method: "PATCH" }),
      ),
    )
  })

  it("removes a category when its figure is cleared", async () => {
    scenarioExpenses = [food]
    renderExpenses()

    const input = screen.getByLabelText("Monthly Food")
    fireEvent.change(input, { target: { value: "" } })
    fireEvent.blur(input)

    await waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/independence/work-scenarios/s1/expenses/e1",
        { method: "DELETE" },
      ),
    )
  })

  it("saves nothing when a figure is left as it was", () => {
    scenarioExpenses = [food]
    renderExpenses()

    fireEvent.blur(screen.getByLabelText("Monthly Food"))
    fireEvent.blur(screen.getByLabelText("Monthly Housing"))

    expect(global.fetch).not.toHaveBeenCalled()
  })

  it("adds a named category of the owner's own", async () => {
    renderExpenses()

    fireEvent.change(screen.getByLabelText("New category name"), {
      target: { value: "Gym" },
    })
    fireEvent.change(screen.getByLabelText("New category monthly amount"), {
      target: { value: "80" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Add" }))

    await waitFor(() => expect(global.fetch).toHaveBeenCalled())
    const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body)
    expect(body.categoryLabelId).toMatch(/^custom-/)
    expect(body).toMatchObject({ categoryName: "Gym", monthlyAmount: 80 })
  })

  it("tells the editor whether the work plan has categories", () => {
    const onCategorisedChange = jest.fn()
    scenarioExpenses = [food]
    renderExpenses(jest.fn(), onCategorisedChange)

    expect(onCategorisedChange).toHaveBeenLastCalledWith(true)
  })

  it("shows the server's total under the categories", () => {
    scenarioExpenses = [food]
    renderExpenses()

    expect(screen.getByText("Monthly Expenses")).toBeInTheDocument()
    expect(screen.getByText("SGD500")).toBeInTheDocument()
  })

  it("shows no total before any category has a figure", () => {
    renderExpenses()

    expect(screen.queryByText("Monthly Expenses")).not.toBeInTheDocument()
  })

  it("saves the day a category falls due", async () => {
    scenarioExpenses = [food]
    renderExpenses()

    fireEvent.change(screen.getByLabelText("Food paid on"), {
      target: { value: "15" },
    })

    await waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/independence/work-scenarios/s1/expenses/e1",
        expect.objectContaining({ method: "PATCH" }),
      ),
    )
    const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body)
    expect(body).toMatchObject({ dueDay: 15, monthlyAmount: 500 })
  })

  it("puts a category back with the rest", async () => {
    scenarioExpenses = [{ ...food, dueDay: 15 }]
    renderExpenses()

    const day = screen.getByLabelText("Food paid on")
    expect(day).toHaveValue("15")
    expect(
      within(day).getByRole("option", { name: "Day 31" }),
    ).toBeInTheDocument()
    fireEvent.change(day, { target: { value: "" } })

    await waitFor(() => expect(global.fetch).toHaveBeenCalled())
    const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body)
    expect(body.dueDay).toBeNull()
  })

  it("keeps a category's day when its amount changes", async () => {
    scenarioExpenses = [{ ...food, dueDay: 5 }]
    renderExpenses()

    const input = screen.getByLabelText("Monthly Food")
    fireEvent.change(input, { target: { value: "650" } })
    fireEvent.blur(input)

    await waitFor(() => expect(global.fetch).toHaveBeenCalled())
    const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body)
    expect(body).toMatchObject({ dueDay: 5, monthlyAmount: 650 })
  })

  it("offers a day only once a category has an amount", () => {
    scenarioExpenses = [food]
    renderExpenses()

    expect(screen.getByLabelText("Food paid on")).toBeEnabled()
    expect(screen.getByLabelText("Housing paid on")).toBeDisabled()
  })

  it("explains how the categories and their days are used", () => {
    renderExpenses()

    expect(screen.getByText("How this works")).toBeInTheDocument()
    expect(
      screen.getByText(/Each new month's spend sheet dates it on that day/),
    ).toBeInTheDocument()
  })

  it("shows the error when a save fails", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok: false, status: 400 }),
    ) as jest.Mock
    renderExpenses()

    const input = screen.getByLabelText("Monthly Food")
    fireEvent.change(input, { target: { value: "300" } })
    fireEvent.blur(input)

    expect(await screen.findByRole("alert")).toHaveTextContent("400")
  })

  it("keeps a new category's name and amount when adding it fails", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok: false, status: 400 }),
    ) as jest.Mock
    renderExpenses()

    fireEvent.change(screen.getByLabelText("New category name"), {
      target: { value: "Gym" },
    })
    fireEvent.change(screen.getByLabelText("New category monthly amount"), {
      target: { value: "80" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Add" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("400")
    expect(screen.getByLabelText("New category name")).toHaveValue("Gym")
    expect(screen.getByLabelText("New category monthly amount")).toHaveValue(80)
  })
})
