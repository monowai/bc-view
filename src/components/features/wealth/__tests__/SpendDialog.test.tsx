import React from "react"
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { SWRConfig, useSWRConfig } from "swr"
import { spendSheetKey } from "@utils/api/client/independence"
import "@testing-library/jest-dom"
import SpendDialog from "../SpendDialog"
import type { SpendSheetResponse } from "types/independence"
import {
  makeSpendMonthSummary,
  makeSpendSheet,
  makeSpendSheetRow,
} from "@test-fixtures/independence"

const housing = makeSpendSheetRow()
const travel = makeSpendSheetRow({
  categoryLabelId: "travel",
  categoryName: "Travel",
  budget: 1000,
  actual: null,
})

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

/** The month's sheet svc-retire serves; an unlisted month opens seeded from the budget. */
let sheets: Record<string, SpendSheetResponse> = {}
const seededSheet = (month: string): SpendSheetResponse =>
  makeSpendSheet({
    month,
    rows: [
      makeSpendSheetRow({ actual: 2000, seeded: true }),
      makeSpendSheetRow({ ...travel, actual: 1000, seeded: true }),
    ],
  })
let sheetFails = false

// Portfolios holding each account, served by the asset positions endpoint.
let holders: Record<string, Array<{ id: string; code: string }>> = {}

const ok = (body: unknown): Promise<unknown> =>
  Promise.resolve({ ok: true, json: () => Promise.resolve(body) })

const renderDialog = async (
  onSaved = jest.fn(),
  overrides: Partial<React.ComponentProps<typeof SpendDialog>> = {},
): Promise<void> => {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <SpendDialog
        initialMonth="2026-11"
        sheets={[makeSpendMonthSummary()]}
        historyMonths={["2026-10", "2026-11"]}
        accounts={accounts}
        onClose={jest.fn()}
        onSaved={onSaved}
        {...overrides}
      />
    </SWRConfig>,
  )
  await screen.findByRole("tablist")
}

const sheetUrls = (): string[] =>
  (global.fetch as jest.Mock).mock.calls
    .map(([url]) => url as string)
    .filter((url) => url.endsWith("/sheet"))

describe("SpendDialog", () => {
  beforeEach(() => {
    holders = { dbs: [{ id: "p1", code: "MAIN" }] }
    sheets = { "2026-11": makeSpendSheet({ rows: [housing, travel] }) }
    sheetFails = false
    global.fetch = jest.fn().mockImplementation((url: string) => {
      const month = /spend\/(\d{4}-\d{2})\/sheet$/.exec(url)?.[1]
      if (month) {
        if (sheetFails) {
          return Promise.resolve({
            ok: false,
            json: () => Promise.resolve({ message: "HTTP 500" }),
          })
        }
        return ok(sheets[month] ?? seededSheet(month))
      }
      const held = /assets\/([^/]+)\/positions/.exec(url)?.[1]
      const data = held
        ? (holders[held] ?? []).map((portfolio) => ({ portfolio }))
        : []
      return ok({ data })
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

  it("lists each row of the month's sheet with its budget and recorded figure", async () => {
    await renderDialog()
    expect(sheetUrls()).toEqual(["/api/independence/spend/2026-11/sheet"])
    expect(screen.getByText("November 2026")).toBeInTheDocument()
    expect(screen.getByText("Housing")).toBeInTheDocument()
    expect(screen.getByTestId("budget-housing")).toHaveTextContent("SGD 2,000")
    expect(screen.getByLabelText("Housing actual")).toHaveValue("2100")
  })

  it("rebuilds the month when its sheet comes back with other categories", async () => {
    render(
      <SWRConfig
        value={{
          provider: () => new Map(),
          dedupingInterval: 0,
          focusThrottleInterval: 0,
        }}
      >
        <SpendDialog
          initialMonth="2026-11"
          sheets={[makeSpendMonthSummary()]}
          historyMonths={["2026-10", "2026-11"]}
          accounts={accounts}
          onClose={jest.fn()}
          onSaved={jest.fn()}
        />
      </SWRConfig>,
    )
    await screen.findByLabelText("Housing actual")
    sheets["2026-11"] = makeSpendSheet({
      rows: [
        housing,
        makeSpendSheetRow({
          categoryLabelId: "custom-1",
          categoryName: "Gym",
          budget: 340,
          actual: null,
        }),
      ],
    })

    fireEvent.focus(window)

    expect(await screen.findByLabelText("Gym actual")).toBeInTheDocument()
    expect(screen.queryByLabelText("Travel actual")).not.toBeInTheDocument()
  })

  it("lists a custom category the plan budgets, as the sheet serves it", async () => {
    sheets["2026-11"] = makeSpendSheet({
      rows: [
        housing,
        makeSpendSheetRow({
          categoryLabelId: "custom-pets",
          categoryName: "Pets",
          budget: 150,
          actual: null,
        }),
      ],
    })
    await renderDialog()
    expect(screen.getByText("Pets")).toBeInTheDocument()
    expect(screen.getByTestId("budget-custom-pets")).toHaveTextContent(
      "SGD 150",
    )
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
    expect(screen.getByTestId("total-actual")).toHaveTextContent("SGD 2,100")
    // Only housing has an actual: 2,100 against its 2,000 budget.
    expect(screen.getByTestId("total-variance")).toHaveTextContent("SGD 100")
  })

  it("signs spend over budget and leaves an exact match uncoloured", async () => {
    await renderDialog()
    expect(screen.getByTestId("total-variance")).toHaveTextContent("+SGD 100")
    expect(screen.getByTestId("total-variance")).toHaveClass("text-loss")
    fireEvent.change(screen.getByLabelText("Housing actual"), {
      target: { value: "2000" },
    })
    expect(screen.getByTestId("total-variance")).toHaveTextContent("SGD 0")
    expect(screen.getByTestId("total-variance")).not.toHaveClass("text-gain")
  })

  it("starts an estimated month at the system's estimate", async () => {
    sheets["2026-11"] = makeSpendSheet({
      rows: [makeSpendSheetRow({ actual: 2500, estimated: true })],
    })
    await renderDialog()
    expect(screen.getByLabelText("Housing actual")).toHaveValue("2500")
    expect(
      screen.getByText(
        "Estimated — change what differs, then save to record it",
      ),
    ).toBeInTheDocument()
  })

  it("starts an empty month at the actual the sheet seeded from the budget", async () => {
    sheets["2026-11"] = seededSheet("2026-11")
    await renderDialog()
    expect(screen.getByLabelText("Housing actual")).toHaveValue("2000")
    expect(screen.getByLabelText("Travel actual")).toHaveValue("1000")
    expect(screen.queryByText(/^Estimated/)).not.toBeInTheDocument()
  })

  it("fetches each month's own sheet as the user steps months", async () => {
    await renderDialog()
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }))
    expect(await screen.findByText("October 2026")).toBeInTheDocument()
    expect(await screen.findByLabelText("Housing actual")).toHaveValue("2000")
    expect(sheetUrls()).toContain("/api/independence/spend/2026-10/sheet")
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

  it("saves the month's entries in the sheet's currency", async () => {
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
        { categoryLabelId: "housing", categoryName: "Housing", actual: 2100 },
        { categoryLabelId: "travel", categoryName: "Travel", actual: 450 },
      ],
      debit: null,
    })
  })

  it("saves every row the sheet lists, a category no longer listed included", async () => {
    sheets["2026-11"] = makeSpendSheet({
      rows: [
        housing,
        makeSpendSheetRow({
          categoryLabelId: "gone",
          categoryName: "Old category",
          budget: null,
          actual: 75,
        }),
      ],
    })
    const onSaved = jest.fn()
    await renderDialog(onSaved)
    expect(screen.getByLabelText("Old category actual")).toHaveValue("75")
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(savedBody().entries.map((e) => e.categoryLabelId)).toEqual([
      "housing",
      "gone",
    ])
  })

  it("will not record without a budget plan", async () => {
    sheets["2026-11"] = makeSpendSheet({
      budgetCurrency: null,
      rows: [makeSpendSheetRow({ budget: null })],
    })
    await renderDialog()
    expect(
      screen.getByText(
        "Recording spend needs a budget. Set one up in your plan.",
      ),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText("Housing actual")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled()
  })

  it("will not record when the plan budgets nothing", async () => {
    sheets["2026-11"] = makeSpendSheet({
      rows: [makeSpendSheetRow({ budget: null, actual: null })],
    })
    await renderDialog()
    expect(
      screen.getByText(
        "Recording spend needs a budget. Set one up in your plan.",
      ),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText("Housing actual")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled()
  })

  it("will not record with no currency to record in", async () => {
    sheets["2026-11"] = makeSpendSheet({
      currency: null,
      budgetCurrency: null,
      rows: [],
    })
    await renderDialog()
    expect(
      screen.getByText(
        "Recording spend needs a budget. Set one up in your plan.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled()
  })

  it("still records against a plan budgeted in another currency, without comparing", async () => {
    sheets["2026-11"] = makeSpendSheet({
      currency: "USD",
      budgetCurrency: "SGD",
      rows: [
        makeSpendSheetRow({ budget: null }),
        makeSpendSheetRow({ ...travel, budget: null }),
      ],
    })
    const onSaved = jest.fn()
    await renderDialog(onSaved)
    expect(
      screen.getByText(
        "Spend is logged in USD, so it is not compared with your plan's SGD budget.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByTestId("budget-housing")).toHaveTextContent("—")
    expect(screen.queryByTestId("total-variance")).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
  })

  it("offers no form when the month's sheet fails to load, so a save cannot wipe it", async () => {
    sheetFails = true
    render(
      <SWRConfig
        value={{
          provider: () => new Map(),
          dedupingInterval: 0,
          shouldRetryOnError: false,
        }}
      >
        <SpendDialog
          initialMonth="2026-11"
          sheets={[]}
          historyMonths={[]}
          accounts={[]}
          onClose={jest.fn()}
          onSaved={jest.fn()}
        />
      </SWRConfig>,
    )
    expect(
      await screen.findByText("Could not load your spend. Try again later."),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "Save" }),
    ).not.toBeInTheDocument()
  })

  it("keeps the form and its edits when only a refresh of the sheet fails", async () => {
    let refresh: () => Promise<unknown> = () => Promise.resolve()
    const Refresher = (): null => {
      const { mutate } = useSWRConfig()
      refresh = () => mutate(spendSheetKey("2026-11"))
      return null
    }
    render(
      <SWRConfig
        value={{
          provider: () => new Map(),
          dedupingInterval: 0,
          shouldRetryOnError: false,
        }}
      >
        <Refresher />
        <SpendDialog
          initialMonth="2026-11"
          sheets={[]}
          historyMonths={[]}
          accounts={accounts}
          onClose={jest.fn()}
          onSaved={jest.fn()}
        />
      </SWRConfig>,
    )
    const travelInput = await screen.findByLabelText("Travel actual")
    fireEvent.focus(travelInput)
    fireEvent.change(travelInput, { target: { value: "750" } })
    fireEvent.blur(travelInput)
    sheetFails = true
    await act(async () => {
      await refresh().catch(() => undefined)
    })
    expect(
      screen.queryByText("Could not load your spend. Try again later."),
    ).not.toBeInTheDocument()
    expect(screen.getByLabelText("Travel actual")).toHaveValue("750")
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled()
  })

  it("charts recorded months on the History tab", async () => {
    await renderDialog()
    fireEvent.click(screen.getByRole("tab", { name: "History" }))
    expect(
      await screen.findByRole("list", { name: "Legend" }),
    ).toHaveTextContent("Housing")
    expect(screen.queryByLabelText("Housing actual")).not.toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "Save" }),
    ).not.toBeInTheDocument()
  })

  it("shows the service's reason when it refuses the save", async () => {
    await renderDialog(jest.fn())
    ;(global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 400,
      json: () =>
        Promise.resolve({
          message: "Spend is recorded in SGD; NZD cannot be mixed in",
        }),
    })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    expect(
      await screen.findByText(
        "Spend is recorded in SGD; NZD cannot be mixed in",
      ),
    ).toBeInTheDocument()
  })

  it("shows the error and stays open when the save fails", async () => {
    const onSaved = jest.fn()
    await renderDialog(onSaved)
    ;(global.fetch as jest.Mock).mockResolvedValue({ ok: false, status: 500 })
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
    expect(screen.getByTestId("total-actual")).toHaveTextContent("SGD 2,000")
  })

  it("offers no budget copy for a category without a budget", async () => {
    sheets["2026-11"] = makeSpendSheet({
      rows: [housing, makeSpendSheetRow({ ...travel, budget: null })],
    })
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
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }))
    expect(await screen.findByText("October 2026")).toBeInTheDocument()
    expect(await screen.findByLabelText("Debit from")).toHaveValue("ocbc")
  })

  it("still opens a debited month on its own account after another is chosen", async () => {
    sheets["2026-10"] = { ...seededSheet("2026-10"), debit: debit("dbs") }
    await renderDialog()
    fireEvent.change(screen.getByLabelText("Debit from"), {
      target: { value: "ocbc" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }))
    await screen.findByText("October 2026")
    expect(await screen.findByLabelText("Debit from")).toHaveValue("dbs")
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
    await renderDialog()
    ;(global.fetch as jest.Mock).mockImplementation(() =>
      Promise.resolve({ ok: false, json: () => Promise.resolve({}) }),
    )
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
