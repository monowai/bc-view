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
    expect(labels).toEqual(["Monthly Housing", "Monthly Food", "Monthly Gym"])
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

  it("saves no figure below zero, and says so", () => {
    scenarioExpenses = [food]
    renderExpenses()

    const input = screen.getByLabelText("Monthly Food")
    fireEvent.change(input, { target: { value: "-5" } })
    fireEvent.blur(input)

    expect(global.fetch).not.toHaveBeenCalled()
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter zero or more for Food",
    )
  })

  describe("adding a category", () => {
    const open = (): HTMLElement => {
      fireEvent.click(screen.getByRole("button", { name: "Add category" }))
      return screen.getByRole("dialog", { name: "New budget category" })
    }
    const fill = (name: string, amount: string): void => {
      fireEvent.change(screen.getByLabelText("Name"), {
        target: { value: name },
      })
      fireEvent.change(screen.getByLabelText("Monthly budget (SGD)"), {
        target: { value: amount },
      })
    }

    it("saves it only on Save, then closes", async () => {
      renderExpenses()
      const dialog = open()
      expect(
        within(dialog).getByRole("button", { name: "Save" }),
      ).toBeDisabled()
      fill(" Gym ", "80")
      expect(global.fetch).not.toHaveBeenCalled()

      fireEvent.click(within(dialog).getByRole("button", { name: "Save" }))

      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
      const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body)
      expect(body.categoryLabelId).toMatch(/^custom-/)
      expect(body).toMatchObject({ categoryName: "Gym", monthlyAmount: 80 })
    })

    it("saves on Enter once both are filled in", async () => {
      renderExpenses()
      open()
      fill("Gym", "")
      fireEvent.keyDown(screen.getByLabelText("Name"), { key: "Enter" })
      expect(global.fetch).not.toHaveBeenCalled()

      fill("Gym", "80")
      fireEvent.keyDown(screen.getByLabelText("Name"), { key: "Enter" })

      await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1))
    })

    it("leaves an Enter that ends composed text to the text", () => {
      renderExpenses()
      open()
      fill("Gym", "80")

      fireEvent.keyDown(screen.getByLabelText("Name"), {
        key: "Enter",
        isComposing: true,
      })

      expect(global.fetch).not.toHaveBeenCalled()
    })

    it("saves nothing on Cancel, and starts empty next time", () => {
      renderExpenses()
      const dialog = open()
      fill("Gym", "80")

      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))

      expect(screen.queryByRole("dialog")).toBeNull()
      expect(global.fetch).not.toHaveBeenCalled()
      open()
      expect(screen.getByLabelText("Name")).toHaveValue("")
    })

    it("refuses a name the budget already has", () => {
      renderExpenses()
      const dialog = open()

      fill("food", "80")

      expect(within(dialog).getByRole("alert")).toHaveTextContent(
        "Your budget already has Food",
      )
      expect(
        within(dialog).getByRole("button", { name: "Save" }),
      ).toBeDisabled()
    })

    it("stays open with what was typed, and says why, when saving fails", async () => {
      global.fetch = jest.fn(() =>
        Promise.resolve({ ok: false, status: 400 }),
      ) as jest.Mock
      renderExpenses()
      const dialog = open()
      fill("Gym", "80")

      fireEvent.click(within(dialog).getByRole("button", { name: "Save" }))

      expect(await within(dialog).findByRole("alert")).toHaveTextContent("400")
      expect(screen.getByLabelText("Name")).toHaveValue("Gym")
      expect(screen.getAllByRole("alert")).toHaveLength(1)

      fill("Gym club", "80")
      expect(screen.queryByRole("alert")).toBeNull()
    })
  })

  it("drops a failed save's message once a category is added", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 400 })
      .mockResolvedValue({ ok: true }) as jest.Mock
    renderExpenses()
    const input = screen.getByLabelText("Monthly Food")
    fireEvent.change(input, { target: { value: "300" } })
    fireEvent.blur(input)
    await screen.findByRole("alert")

    fireEvent.click(screen.getByRole("button", { name: "Add category" }))
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Gym" },
    })
    fireEvent.change(screen.getByLabelText("Monthly budget (SGD)"), {
      target: { value: "80" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(screen.queryByRole("alert")).toBeNull()
  })

  describe("removing a category", () => {
    const gym = {
      ...food,
      id: "e2",
      categoryLabelId: "custom-1",
      categoryName: "Gym",
      monthlyAmount: 80,
    }

    it("removes one of the owner's own once confirmed", async () => {
      scenarioExpenses = [food, gym]
      const onChanged = jest.fn()
      renderExpenses(onChanged)
      fireEvent.click(screen.getByRole("button", { name: "Remove Gym" }))
      const dialog = screen.getByRole("dialog", { name: "Remove Gym?" })
      expect(global.fetch).not.toHaveBeenCalled()

      fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }))

      await waitFor(() => expect(onChanged).toHaveBeenCalled())
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/independence/work-scenarios/s1/expenses/e2",
        { method: "DELETE" },
      )
      expect(screen.queryByRole("dialog")).toBeNull()
    })

    it("asks before a cleared figure removes one, and restores it on Cancel", () => {
      scenarioExpenses = [gym]
      renderExpenses()
      const input = screen.getByLabelText("Monthly Gym")
      fireEvent.change(input, { target: { value: "" } })
      fireEvent.blur(input)

      const dialog = screen.getByRole("dialog", { name: "Remove Gym?" })
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))

      expect(global.fetch).not.toHaveBeenCalled()
      expect(input).toHaveValue(80)
    })

    it("says why in the dialog when removing fails", async () => {
      scenarioExpenses = [gym]
      global.fetch = jest.fn(() =>
        Promise.resolve({ ok: false, status: 500 }),
      ) as jest.Mock
      renderExpenses()
      fireEvent.click(screen.getByRole("button", { name: "Remove Gym" }))
      const dialog = screen.getByRole("dialog")

      fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }))

      expect(await within(dialog).findByRole("alert")).toHaveTextContent("500")
    })

    it("keeps Remove disabled while it runs, though another save ends", async () => {
      scenarioExpenses = [food, gym]
      const settle: Record<string, (response: unknown) => void> = {}
      global.fetch = jest.fn(
        (_url: string, init: RequestInit) =>
          new Promise((resolve) => {
            settle[String(init.method)] = resolve
          }),
      ) as jest.Mock
      const onChanged = jest.fn()
      renderExpenses(onChanged)
      const input = screen.getByLabelText("Monthly Food")
      fireEvent.change(input, { target: { value: "650" } })
      fireEvent.blur(input)
      fireEvent.click(screen.getByRole("button", { name: "Remove Gym" }))
      const dialog = screen.getByRole("dialog")
      fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }))
      expect(input).toBeDisabled()

      settle.PATCH({ ok: true })

      await waitFor(() => expect(input).toBeEnabled())
      expect(
        within(dialog).getByRole("button", { name: "Removing..." }),
      ).toBeDisabled()
      settle.DELETE({ ok: true })
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
      expect(onChanged).toHaveBeenCalledTimes(2)
    })

    it("keeps it on Cancel", () => {
      scenarioExpenses = [gym]
      renderExpenses()
      fireEvent.click(screen.getByRole("button", { name: "Remove Gym" }))

      fireEvent.click(screen.getByRole("button", { name: "Cancel" }))

      expect(screen.queryByRole("dialog")).toBeNull()
      expect(global.fetch).not.toHaveBeenCalled()
    })

    it("offers it for no standard category, which every budget lists", () => {
      scenarioExpenses = [food, gym]
      renderExpenses()

      expect(screen.getAllByRole("button", { name: /^Remove/ })).toEqual([
        screen.getByRole("button", { name: "Remove Gym" }),
      ])
    })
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
})
