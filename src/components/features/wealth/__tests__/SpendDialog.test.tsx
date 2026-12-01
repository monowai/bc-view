import React from "react"
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { SWRConfig } from "swr"
import "@testing-library/jest-dom"
import SpendDialog from "../SpendDialog"
import type { SpendEntry, SpendSheetResponse } from "types/independence"
import { makeSpendSheet, makeSpendSheetRow } from "@test-fixtures/independence"

const housing = (
  overrides: Parameters<typeof makeSpendSheetRow>[0] = {},
): ReturnType<typeof makeSpendSheetRow> =>
  makeSpendSheetRow({
    categoryLabelId: "housing",
    categoryName: "Housing",
    budget: 2000,
    ...overrides,
  })
const travel = (
  overrides: Parameters<typeof makeSpendSheetRow>[0] = {},
): ReturnType<typeof makeSpendSheetRow> =>
  makeSpendSheetRow({
    categoryLabelId: "travel",
    categoryName: "Travel",
    budget: 1000,
    ...overrides,
  })

const entries: SpendEntry[] = [
  {
    month: "2026-11",
    categoryLabelId: "housing",
    categoryName: "Housing",
    actual: 2100,
    currency: "SGD",
    estimated: false,
  },
]

const accounts = [
  { id: "dbs", name: "DBS Savings" },
  { id: "ocbc", name: "OCBC" },
]

const debit = (
  cashAssetId: string,
  portfolioId = "p1",
): SpendSheetResponse["debit"] => ({
  portfolioId,
  cashAssetId,
  amount: 100,
  currency: "SGD",
})

// svc-retire's sheet per month: November recorded, October seeded from budget.
let sheets: Record<string, SpendSheetResponse> = {}
// Portfolios holding each account, served by the asset positions endpoint.
let holders: Record<string, Array<{ id: string; code: string }>> = {}
let putResponse: { ok: boolean; status: number; json?: () => Promise<unknown> }
let sheetFails = false
let sheetPending = false
let positionsFail = false

const renderDialog = async (
  onSaved = jest.fn(),
  overrides: Partial<React.ComponentProps<typeof SpendDialog>> = {},
): Promise<void> => {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <SpendDialog
        budgets={{ housing: 2000, travel: 1000 }}
        entries={entries}
        currency="SGD"
        currencySymbol="S$"
        initialMonth="2026-11"
        historyMonths={["2026-10", "2026-11"]}
        planCurrency="SGD"
        accounts={accounts}
        onClose={jest.fn()}
        onSaved={onSaved}
        {...overrides}
      />
    </SWRConfig>,
  )
  if (!sheetPending && !sheetFails) {
    await screen.findByRole("table", { name: "Spend by category" })
  }
}

/** Move to another month and wait for its sheet. */
const goToMonth = async (direction: "Previous" | "Next"): Promise<void> => {
  fireEvent.click(screen.getByRole("button", { name: `${direction} month` }))
  await screen.findByRole("table", { name: "Spend by category" })
}

describe("SpendDialog", () => {
  beforeEach(() => {
    sheets = {
      "2026-11": makeSpendSheet({
        month: "2026-11",
        rows: [housing({ actual: 2100 }), travel()],
      }),
      "2026-10": makeSpendSheet({
        month: "2026-10",
        rows: [
          housing({ actual: 2000, seeded: true }),
          travel({ actual: 1000, seeded: true }),
        ],
      }),
    }
    holders = { dbs: [{ id: "p1", code: "MAIN" }] }
    putResponse = { ok: true, status: 200, json: () => Promise.resolve({}) }
    sheetFails = false
    sheetPending = false
    positionsFail = false
    global.fetch = jest
      .fn()
      .mockImplementation((url: string, init?: RequestInit) => {
        if (init?.method === "PUT") return Promise.resolve(putResponse)
        const month = /spend\/(\d{4}-\d{2})\/sheet$/.exec(url)?.[1]
        if (month) {
          if (sheetPending) return new Promise(() => undefined)
          if (sheetFails) {
            return Promise.resolve({
              ok: false,
              status: 500,
              json: () => Promise.resolve({ message: "boom" }),
            })
          }
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve(sheets[month] ?? makeSpendSheet({ month })),
          })
        }
        const held = /assets\/([^/]+)\/positions/.exec(url)?.[1]
        if (held && positionsFail) {
          return Promise.resolve({ ok: false, json: () => Promise.resolve({}) })
        }
        const data = held
          ? (holders[held] ?? []).map((portfolio) => ({ portfolio }))
          : []
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ data }),
        })
      }) as jest.Mock
  })

  const savedBody = (): {
    entries: Array<{ categoryLabelId: string }>
    debit: { portfolioId: string; cashAssetId: string } | null
  } => {
    const call = (global.fetch as jest.Mock).mock.calls.find(
      ([, init]) => init?.method === "PUT",
    )
    return JSON.parse(call[1].body)
  }

  it("loads the month's sheet from svc-retire", async () => {
    await renderDialog()
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/independence/spend/2026-11/sheet",
    )
  })

  it("shows a spinner while the month's sheet loads", async () => {
    sheetPending = true
    await renderDialog()
    expect(screen.getByText("Loading…")).toBeInTheDocument()
    expect(screen.queryByLabelText("Housing actual")).not.toBeInTheDocument()
  })

  it("says the month could not be loaded and offers no save", async () => {
    sheetFails = true
    await renderDialog()
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not load spend for November 2026. Try again later.",
    )
    expect(
      screen.queryByRole("button", { name: "Save" }),
    ).not.toBeInTheDocument()
  })

  it("lists each category on the sheet with its budget and the month's recorded figures", async () => {
    await renderDialog()
    expect(screen.getByText("November 2026")).toBeInTheDocument()
    expect(screen.getByText("Housing")).toBeInTheDocument()
    expect(screen.getByText("S$2,000")).toBeInTheDocument()
    expect(screen.getByLabelText("Housing actual")).toHaveValue("2100")
  })

  it("lists a plan's custom category from the sheet with its budget", async () => {
    sheets["2026-11"].rows.push(
      makeSpendSheetRow({
        categoryLabelId: "custom-gym",
        categoryName: "Gym",
        budget: 120,
      }),
    )
    await renderDialog()
    expect(screen.getByText("Gym")).toBeInTheDocument()
    expect(screen.getByTestId("budget-custom-gym")).toHaveTextContent("S$120")
    expect(screen.getByLabelText("Gym actual")).toHaveValue("")
  })

  it("has no projected column", async () => {
    await renderDialog()
    expect(
      screen.queryByRole("columnheader", { name: "Projected" }),
    ).not.toBeInTheDocument()
  })

  it("opens an unrecorded category empty in a month with spend recorded", async () => {
    await renderDialog()
    expect(screen.getByLabelText("Travel actual")).toHaveValue("")
  })

  it("totals budget and actual, with the variance against the budget of the categories filled in", async () => {
    await renderDialog()
    expect(screen.getByTestId("total-actual")).toHaveTextContent("S$2,100")
    // Only housing has an actual: 2,100 against its 2,000 budget.
    expect(screen.getByTestId("total-variance")).toHaveTextContent("S$100")
  })

  it("signs spend over budget and leaves an exact match uncoloured", async () => {
    await renderDialog()
    expect(screen.getByTestId("total-variance")).toHaveTextContent("+S$100")
    expect(screen.getByTestId("total-variance")).toHaveClass("text-loss")
    fireEvent.change(screen.getByLabelText("Housing actual"), {
      target: { value: "2000" },
    })
    expect(screen.getByTestId("total-variance")).toHaveTextContent("S$0")
    expect(screen.getByTestId("total-variance")).not.toHaveClass("text-gain")
  })

  it("starts an estimated month at the system's estimate", async () => {
    sheets["2026-10"] = makeSpendSheet({
      month: "2026-10",
      rows: [housing({ actual: 2500, estimated: true }), travel()],
    })
    await renderDialog(jest.fn(), { initialMonth: "2026-10" })
    expect(screen.getByLabelText("Housing actual")).toHaveValue("2500")
    expect(
      screen.getByText(
        "Estimated — change what differs, then save to record it",
      ),
    ).toBeInTheDocument()
  })

  it("prefills a month with nothing recorded from the sheet's seeded actuals", async () => {
    await renderDialog()
    await goToMonth("Previous")
    expect(screen.getByText("October 2026")).toBeInTheDocument()
    expect(screen.getByLabelText("Housing actual")).toHaveValue("2000")
    expect(screen.getByLabelText("Travel actual")).toHaveValue("1000")
    expect(
      screen.queryByText(/^Estimated — change what differs/),
    ).not.toBeInTheDocument()
  })

  it("labels the variance Actual vs. Budget", async () => {
    await renderDialog()
    expect(screen.getByText("Actual vs. Budget")).toBeInTheDocument()
  })

  it("works out an actual typed as a sum", async () => {
    const onSaved = jest.fn()
    await renderDialog(onSaved)
    const travelInput = screen.getByLabelText("Travel actual")
    fireEvent.focus(travelInput)
    fireEvent.change(travelInput, { target: { value: "200+300" } })
    fireEvent.blur(travelInput)
    expect(travelInput).toHaveValue("500")
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(savedBody().entries).toContainEqual({
      categoryLabelId: "travel",
      categoryName: "Travel",
      actual: 500,
    })
  })

  it("saves the month's entries", async () => {
    const onSaved = jest.fn()
    await renderDialog(onSaved)
    fireEvent.change(screen.getByLabelText("Travel actual"), {
      target: { value: "450" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    const [url, init] = (global.fetch as jest.Mock).mock.calls.find(
      ([, i]) => i?.method === "PUT",
    )
    expect(url).toBe("/api/independence/spend/2026-11")
    expect(JSON.parse(init.body)).toEqual({
      currency: "SGD",
      entries: [
        {
          categoryLabelId: "housing",
          categoryName: "Housing",
          actual: 2100,
        },
        {
          categoryLabelId: "travel",
          categoryName: "Travel",
          actual: 450,
        },
      ],
      debit: null,
    })
  })

  it("explains when there are no expense categories to record against", async () => {
    sheets["2026-11"] = makeSpendSheet({ rows: [] })
    await renderDialog(jest.fn(), { entries: [] })
    expect(screen.getByText("No expense categories yet.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled()
  })

  it("records spend with no plan budget, showing no budget or variance", async () => {
    sheets["2026-11"] = makeSpendSheet({
      budgetCurrency: null,
      rows: [housing({ budget: null, actual: 2100 }), travel({ budget: null })],
    })
    await renderDialog(jest.fn(), { budgets: {}, planCurrency: null })
    expect(screen.getByLabelText("Housing actual")).toHaveValue("2100")
    expect(screen.getByLabelText("Travel actual")).toHaveValue("")
    expect(screen.getByTestId("budget-housing")).toHaveTextContent("—")
    expect(screen.queryByTestId("total-variance")).not.toBeInTheDocument()
    expect(screen.queryByText("Actual vs. Budget")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled()
  })

  it("omits a category the sheet does not list, and saves without it", async () => {
    const onSaved = jest.fn()
    // Recorded once, since removed: svc-retire leaves it off the sheet.
    await renderDialog(onSaved, {
      entries: [
        ...entries,
        {
          month: "2026-11",
          categoryLabelId: "gone",
          categoryName: "Old category",
          actual: 75,
          currency: "SGD",
          estimated: false,
        },
      ],
    })
    expect(
      screen.queryByLabelText("Old category actual"),
    ).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(savedBody().entries.map((e) => e.categoryLabelId)).toEqual([
      "housing",
    ])
  })

  it("charts recorded months on the History tab", async () => {
    await renderDialog()
    fireEvent.click(screen.getByRole("tab", { name: "History" }))
    expect(screen.getByRole("list", { name: "Legend" })).toHaveTextContent(
      "Housing",
    )
    expect(screen.queryByLabelText("Housing actual")).not.toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "Save" }),
    ).not.toBeInTheDocument()
  })

  it("shows the service's reason when it refuses the save", async () => {
    putResponse = {
      ok: false,
      status: 400,
      json: () =>
        Promise.resolve({
          message: "Spend is recorded in SGD; NZD cannot be mixed in",
        }),
    }
    await renderDialog(jest.fn())
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    expect(
      await screen.findByText(
        "Spend is recorded in SGD; NZD cannot be mixed in",
      ),
    ).toBeInTheDocument()
  })

  it("does not set spend logged in another currency against the budget", async () => {
    sheets["2026-11"] = makeSpendSheet({
      currency: "SGD",
      budgetCurrency: "USD",
      rows: [housing({ budget: null, actual: 2100 }), travel({ budget: null })],
    })
    await renderDialog()
    expect(
      screen.getByText(
        "Spend is logged in SGD, so it is not compared with your plan's USD budget.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByTestId("budget-housing")).toHaveTextContent("—")
    expect(screen.queryByTestId("total-variance")).not.toBeInTheDocument()
  })

  it("shows the error and stays open when the save fails", async () => {
    putResponse = { ok: false, status: 500 }
    const onSaved = jest.fn()
    await renderDialog(onSaved)
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    expect(
      await screen.findByText("Could not save spend for November 2026"),
    ).toBeInTheDocument()
    expect(onSaved).not.toHaveBeenCalled()
  })

  it("debits the account the month was debited from, in the portfolio that holds it", async () => {
    sheets["2026-11"].debit = debit("dbs")
    const onSaved = jest.fn()
    await renderDialog(onSaved)
    expect(screen.getByLabelText("Debit from")).toHaveValue("dbs")
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled(),
    )
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(savedBody().debit).toEqual({ portfolioId: "p1", cashAssetId: "dbs" })
  })

  it("opens on the account the user last chose", async () => {
    sheets["2026-11"].account = { portfolioId: "p1", cashAssetId: "dbs" }
    await renderDialog()
    expect(screen.getByLabelText("Debit from")).toHaveValue("dbs")
  })

  it("opens a debited month on the account it was debited from", async () => {
    sheets["2026-11"].debit = debit("ocbc")
    sheets["2026-11"].account = { portfolioId: "p1", cashAssetId: "dbs" }
    await renderDialog()
    expect(screen.getByLabelText("Debit from")).toHaveValue("ocbc")
  })

  it("debits the remembered portfolio when several hold the account", async () => {
    holders = {
      dbs: [
        { id: "p1", code: "MAIN" },
        { id: "p2", code: "JOINT" },
      ],
    }
    sheets["2026-11"].account = { portfolioId: "p2", cashAssetId: "dbs" }
    const onSaved = jest.fn()
    await renderDialog(onSaved)
    expect(await screen.findByLabelText("Portfolio")).toHaveValue("p2")
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(savedBody().debit).toEqual({ portfolioId: "p2", cashAssetId: "dbs" })
  })

  it("copies a category's budget into its actual", async () => {
    await renderDialog()
    fireEvent.click(
      screen.getByRole("button", { name: "Use budget for Housing" }),
    )
    expect(screen.getByLabelText("Housing actual")).toHaveValue("2000")
    expect(screen.getByTestId("total-actual")).toHaveTextContent("S$2,000")
  })

  it("offers no budget copy for a category without a budget", async () => {
    sheets["2026-11"].rows = [
      housing({ actual: 2100 }),
      travel({ budget: null }),
    ]
    await renderDialog()
    expect(
      screen.queryByRole("button", { name: "Use budget for Travel" }),
    ).not.toBeInTheDocument()
  })

  it("keeps the chosen account when moving to another month", async () => {
    await renderDialog()
    fireEvent.change(screen.getByLabelText("Debit from"), {
      target: { value: "ocbc" },
    })
    await goToMonth("Previous")
    expect(screen.getByText("October 2026")).toBeInTheDocument()
    expect(screen.getByLabelText("Debit from")).toHaveValue("ocbc")
  })

  it("still opens a debited month on its own account after another is chosen", async () => {
    sheets["2026-10"].debit = debit("dbs")
    await renderDialog()
    fireEvent.change(screen.getByLabelText("Debit from"), {
      target: { value: "ocbc" },
    })
    await goToMonth("Previous")
    expect(screen.getByLabelText("Debit from")).toHaveValue("dbs")
  })

  it("warns that a month with no account is a draft", async () => {
    await renderDialog()
    expect(screen.getByText(/^Draft/)).toHaveTextContent(
      "Draft — this won't affect any account until you choose one to debit.",
    )
    fireEvent.change(screen.getByLabelText("Debit from"), {
      target: { value: "dbs" },
    })
    expect(screen.queryByText(/^Draft/)).not.toBeInTheDocument()
  })

  it("debits nothing when no account is chosen", async () => {
    sheets["2026-11"].debit = debit("dbs")
    const onSaved = jest.fn()
    await renderDialog(onSaved)
    fireEvent.change(screen.getByLabelText("Debit from"), {
      target: { value: "" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(savedBody().debit).toBeNull()
  })

  it("will not save against an account no portfolio holds", async () => {
    await renderDialog()
    fireEvent.change(screen.getByLabelText("Debit from"), {
      target: { value: "ocbc" },
    })
    expect(
      await screen.findByText(
        "OCBC is not held in a portfolio, so it cannot be debited.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled()
  })

  it("says the account's portfolios could not be looked up when that request fails", async () => {
    positionsFail = true
    await renderDialog()
    fireEvent.change(screen.getByLabelText("Debit from"), {
      target: { value: "dbs" },
    })
    expect(
      await screen.findByText(
        "Could not find which portfolio holds DBS Savings, so it cannot be debited.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled()
  })

  it("asks which portfolio when more than one holds the account", async () => {
    holders = {
      dbs: [
        { id: "p1", code: "MAIN" },
        { id: "p2", code: "JOINT" },
      ],
    }
    const onSaved = jest.fn()
    await renderDialog(onSaved)
    fireEvent.change(screen.getByLabelText("Debit from"), {
      target: { value: "dbs" },
    })
    const portfolio = await screen.findByLabelText("Portfolio")
    expect(within(portfolio).getAllByRole("option")).toHaveLength(2)
    fireEvent.change(portfolio, { target: { value: "p2" } })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(savedBody().debit).toEqual({ portfolioId: "p2", cashAssetId: "dbs" })
  })

  it("offers the account to debit beside the tabs, on both tabs", async () => {
    await renderDialog()
    expect(screen.getByLabelText("Debit from")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("tab", { name: "History" }))
    expect(screen.getByLabelText("Debit from")).toBeInTheDocument()
  })

  it("carries no explanatory footnotes", async () => {
    sheets["2026-11"].debit = debit("dbs")
    await renderDialog()
    expect(screen.queryByText(/Saving posts/)).not.toBeInTheDocument()
    expect(
      screen.queryByText(/One figure per category/),
    ).not.toBeInTheDocument()
  })
})
