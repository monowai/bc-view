import React from "react"
import { SWRConfig } from "swr"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import BudgetDialog from "@components/features/independence/BudgetDialog"
import type { CurrentBudget, PlanExpense } from "types/independence"

const workPlan: CurrentBudget = {
  kind: "WORK_PLAN",
  id: "w1",
  name: "Day job",
  currency: "SGD",
  expensePhase: "WORKING",
}

const stage: CurrentBudget = {
  kind: "PLAN",
  id: "p1",
  name: "Early years",
  currency: "NZD",
  expensePhase: "RETIREMENT",
}

const food = (
  planId: string,
  phase: PlanExpense["expensePhase"],
): PlanExpense => ({
  id: "e1",
  planId,
  categoryLabelId: "food",
  categoryName: "Food",
  monthlyAmount: 500,
  currency: phase === "WORKING" ? "SGD" : "NZD",
  sortOrder: 1,
  expensePhase: phase,
  dueDay: null,
})

const categories = {
  data: [
    { id: "housing", ownerId: "SYSTEM", name: "Housing", sortOrder: 0 },
    { id: "food", ownerId: "SYSTEM", name: "Food", sortOrder: 1 },
  ],
}

/** svc-retire's real shapes: work plans answer with an array, plans wrap theirs in data. */
function routes(budget: CurrentBudget | null): Record<string, unknown> {
  return {
    "/api/independence/spend/budget": { data: budget },
    "/api/independence/categories": categories,
    "/api/independence/work-scenarios/w1/expenses": [food("", "WORKING")],
    "/api/independence/plans/p1/expenses?phase=RETIREMENT": {
      data: [food("p1", "RETIREMENT")],
    },
  }
}

let fetchMock: jest.Mock

function serve(budget: CurrentBudget | null, budgetOk = true): void {
  const bodies = routes(budget)
  fetchMock = jest.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET"
    if (url === "/api/independence/spend/budget" && !budgetOk) {
      return Promise.resolve({
        ok: false,
        status: 500,
        json: () => Promise.resolve({ message: "down" }),
      })
    }
    const body = method === "GET" ? (bodies[url] ?? {}) : {}
    return Promise.resolve({ ok: true, json: () => Promise.resolve(body) })
  })
  global.fetch = fetchMock as unknown as typeof fetch
}

const writes = (): Array<[string, RequestInit]> =>
  fetchMock.mock.calls.filter(
    ([, init]) => init?.method && init.method !== "GET",
  )

const renderDialog = (onClose = jest.fn()): void => {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <BudgetDialog onClose={onClose} />
    </SWRConfig>,
  )
}

const enter = (label: string, value: string): void => {
  const input = screen.getByLabelText(label)
  fireEvent.change(input, { target: { value } })
  fireEvent.blur(input)
}

describe("BudgetDialog", () => {
  afterEach(() => jest.restoreAllMocks())

  it("names the work plan the budget comes from, and its currency", async () => {
    serve(workPlan)
    renderDialog()

    expect(await screen.findByText("Day job")).toBeInTheDocument()
    expect(
      screen.getByText(/Enter Spend measures each month against this budget/),
    ).toHaveTextContent("from your work plan Day job")
    expect(await screen.findAllByText("SGD / month")).not.toHaveLength(0)
  })

  it("edits the work plan's WORKING expenses while the user works", async () => {
    serve(workPlan)
    renderDialog()

    expect(await screen.findByLabelText("Monthly Food")).toHaveValue(500)
    enter("Monthly Food", "650")
    await waitFor(() => expect(writes()).toHaveLength(1))
    enter("Monthly Housing", "1200")
    await waitFor(() => expect(writes()).toHaveLength(2))

    const [update, add] = writes()
    expect(update[0]).toBe("/api/independence/work-scenarios/w1/expenses/e1")
    expect(update[1].method).toBe("PATCH")
    expect(JSON.parse(update[1].body as string)).toMatchObject({
      monthlyAmount: 650,
      expensePhase: "WORKING",
    })
    expect(add[0]).toBe("/api/independence/work-scenarios/w1/expenses")
    expect(add[1].method).toBe("POST")
    expect(JSON.parse(add[1].body as string)).toMatchObject({
      categoryLabelId: "housing",
      monthlyAmount: 1200,
      currency: "SGD",
      expensePhase: "WORKING",
    })
  })

  it("edits the current stage's RETIREMENT expenses once retired", async () => {
    serve(stage)
    renderDialog()

    expect(await screen.findByLabelText("Monthly Food")).toHaveValue(500)
    expect(
      screen.getByText(/Enter Spend measures each month against this budget/),
    ).toHaveTextContent("from your current stage Early years")
    enter("Monthly Food", "650")
    await waitFor(() => expect(writes()).toHaveLength(1))
    enter("Monthly Housing", "1200")
    await waitFor(() => expect(writes()).toHaveLength(2))

    const [update, add] = writes()
    expect(update[0]).toBe("/api/independence/plans/p1/expenses/e1")
    expect(update[1].method).toBe("PATCH")
    expect(JSON.parse(update[1].body as string)).toMatchObject({
      monthlyAmount: 650,
      expensePhase: "RETIREMENT",
    })
    expect(add[0]).toBe("/api/independence/plans/p1/expenses")
    expect(add[1].method).toBe("POST")
    expect(JSON.parse(add[1].body as string)).toMatchObject({
      categoryLabelId: "housing",
      currency: "NZD",
      expensePhase: "RETIREMENT",
    })
  })

  it("removes a stage expense when its figure is cleared", async () => {
    serve(stage)
    renderDialog()

    await screen.findByLabelText("Monthly Food")
    enter("Monthly Food", "")

    await waitFor(() =>
      expect(writes()).toEqual([
        ["/api/independence/plans/p1/expenses/e1", { method: "DELETE" }],
      ]),
    )
  })

  it("sets the day a stage expense is paid on", async () => {
    serve(stage)
    renderDialog()

    fireEvent.change(await screen.findByLabelText("Food paid on"), {
      target: { value: "15" },
    })

    await waitFor(() => expect(writes()).toHaveLength(1))
    const [[url, init]] = writes()
    expect(url).toBe("/api/independence/plans/p1/expenses/e1")
    expect(JSON.parse(init.body as string)).toMatchObject({
      dueDay: 15,
      monthlyAmount: 500,
      expensePhase: "RETIREMENT",
    })
  })

  it("re-reads what Enter Spend measures after a save", async () => {
    serve(workPlan)
    renderDialog()

    await screen.findByLabelText("Monthly Food")
    const budgetReads = (): number =>
      fetchMock.mock.calls.filter(
        ([url]) => url === "/api/independence/spend/budget",
      ).length
    const before = budgetReads()
    enter("Monthly Food", "650")

    await waitFor(() => expect(budgetReads()).toBeGreaterThan(before))
  })

  it("points to Independence to add a work plan when there is no budget", async () => {
    serve(null)
    renderDialog()

    expect(
      await screen.findByRole("link", { name: "Add a work plan" }),
    ).toHaveAttribute("href", "/independence?view=work")
    expect(screen.queryByLabelText("Monthly Food")).not.toBeInTheDocument()
  })

  it("says so when the budget cannot be read", async () => {
    serve(workPlan, false)
    renderDialog()

    expect(
      await screen.findByText("Your budget could not be loaded. Try again."),
    ).toBeInTheDocument()
  })

  it("closes on Done", async () => {
    serve(workPlan)
    const onClose = jest.fn()
    renderDialog(onClose)

    fireEvent.click(await screen.findByRole("button", { name: "Done" }))
    expect(onClose).toHaveBeenCalled()
  })
})
