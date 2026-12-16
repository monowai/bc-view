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
  makeIndependenceSettings,
  makeSpendMonthSummary,
  makeSpendSheet,
  makeSpendSheetRow,
} from "@test-fixtures/independence"
import { makePortfolio } from "@test-fixtures/beancounter"

const housing = makeSpendSheetRow()
const travel = makeSpendSheetRow({
  categoryLabelId: "travel",
  categoryName: "Travel",
  budget: 1000,
  actual: null,
})

const accounts = [
  { id: "dbs", name: "DBS Savings", currency: "SGD" },
  { id: "ocbc", name: "OCBC", currency: "SGD" },
]

const MAIN = makePortfolio({ id: "p1", code: "MAIN" })
const JOINT = makePortfolio({ id: "p2", code: "JOINT" })

/** The account the user's expenses come from, as their settings hold it. */
const preferred = { portfolioId: "p1", cashAssetId: "dbs" }

/** A month's sheet for a user who has chosen their spend account. */
const accountSheet = (
  overrides: Partial<SpendSheetResponse> = {},
): SpendSheetResponse => makeSpendSheet({ account: preferred, ...overrides })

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
  accountSheet({
    month,
    rows: [
      makeSpendSheetRow({ actual: 2000, seeded: true }),
      makeSpendSheetRow({ ...travel, actual: 1000, seeded: true }),
    ],
  })
let sheetFails = false

// Portfolios holding each account, served by the asset positions endpoint.
let holders: Record<string, Array<{ id: string; code: string }>> = {}
/** The user's portfolios: one is zen mode. */
let portfolios = [MAIN]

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
    portfolios = [MAIN]
    sheets = { "2026-11": accountSheet({ rows: [housing, travel] }) }
    sheetFails = false
    global.fetch = jest.fn().mockImplementation((url: string, init) => {
      if (url === "/api/portfolios?inactive=true")
        return ok({ data: portfolios })
      if (url === "/api/independence/settings" && init?.method === "PATCH") {
        // svc-retire now serves the chosen account on every month's sheet.
        const { spendAccount } = JSON.parse(init.body)
        Object.values(sheets).forEach((sheet) => (sheet.account = spendAccount))
        return ok(makeIndependenceSettings({ spendAccount }))
      }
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
    expect(screen.getByLabelText("Housing manual")).toHaveValue("2100")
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
    await screen.findByLabelText("Housing manual")
    sheets["2026-11"] = accountSheet({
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

    expect(await screen.findByLabelText("Gym manual")).toBeInTheDocument()
    expect(screen.queryByLabelText("Travel manual")).not.toBeInTheDocument()
  })

  it("lists a custom category the plan budgets, as the sheet serves it", async () => {
    sheets["2026-11"] = accountSheet({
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

  it("shows a category's card total so far beside its manual spend, counting both", async () => {
    sheets["2026-11"] = accountSheet({
      rows: [
        housing,
        makeSpendSheetRow({
          ...travel,
          actual: 412.5,
          typed: 300,
          cardTotal: 412.5,
        }),
      ],
    })
    await renderDialog()

    expect(screen.getByLabelText("Travel manual")).toHaveValue("300")
    expect(
      screen.getByTestId(`card-${travel.categoryLabelId}`),
    ).toHaveTextContent("SGD 413")
    expect(screen.getByTestId("total-actual")).toHaveTextContent("SGD 2,813")
  })

  it("saves the manual spend for a carded category, and leaves a carded category with no manual spend to its card total", async () => {
    sheets["2026-11"] = accountSheet({
      rows: [
        housing,
        makeSpendSheetRow({
          ...travel,
          actual: 400,
          typed: null,
          cardTotal: 400,
        }),
      ],
    })
    const onSaved = jest.fn()
    await renderDialog(onSaved)
    expect(screen.getByLabelText("Travel manual")).toHaveValue("")

    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(
      savedBody().entries.map(
        (e: { categoryLabelId: string }) => e.categoryLabelId,
      ),
    ).toEqual(["housing"])
  })

  it("adds manual spend to a card total", async () => {
    sheets["2026-11"] = accountSheet({
      rows: [
        housing,
        makeSpendSheetRow({
          ...travel,
          actual: 400,
          typed: null,
          cardTotal: 400,
        }),
      ],
    })
    await renderDialog()
    const travelInput = screen.getByLabelText("Travel manual")
    fireEvent.focus(travelInput)
    fireEvent.change(travelInput, { target: { value: "650" } })
    fireEvent.blur(travelInput)

    expect(screen.getByTestId("total-actual")).toHaveTextContent("SGD 3,150")
  })

  it("shows each category's total, manual plus card, against its budget as it is typed", async () => {
    sheets["2026-11"] = accountSheet({
      rows: [
        housing,
        makeSpendSheetRow({
          ...travel,
          actual: 400,
          typed: null,
          cardTotal: 400,
        }),
      ],
    })
    await renderDialog()
    expect(screen.getByTestId("total-travel")).toHaveTextContent("SGD 400")
    expect(screen.getByTestId("total-travel")).toHaveClass("text-gain")
    expect(screen.getByTestId("total-travel")).toHaveAttribute(
      "title",
      "SGD 600 under budget",
    )

    const travelInput = screen.getByLabelText("Travel manual")
    fireEvent.focus(travelInput)
    fireEvent.change(travelInput, { target: { value: "650" } })
    fireEvent.blur(travelInput)

    expect(screen.getByTestId("total-travel")).toHaveTextContent("SGD 1,050")
    expect(screen.getByTestId("total-travel")).toHaveAttribute(
      "title",
      "SGD 50 over budget",
    )
    expect(screen.getByTestId("total-travel")).toHaveClass("text-loss")
  })

  it("lists categories with no manual amount first and those already paid on a day last", async () => {
    sheets["2026-11"] = accountSheet({
      rows: [
        makeSpendSheetRow({ ...housing, paidOn: "2026-11-15" }),
        makeSpendSheetRow({
          ...travel,
          categoryLabelId: "gym",
          categoryName: "Gym",
          actual: 80,
        }),
        makeSpendSheetRow({ ...travel, actual: null }),
      ],
    })
    await renderDialog()

    expect(
      screen
        .getAllByRole("textbox", { name: / manual$/ })
        .map((input) => input.getAttribute("aria-label")),
    ).toEqual(["Travel manual", "Gym manual", "Housing manual"])
  })

  it("offers its views as Month, Statement, History", async () => {
    await renderDialog()

    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Month",
      "Statement",
      "History",
    ])
  })

  it("opens on the Month view unless told to open on another", async () => {
    await renderDialog()
    expect(screen.getByRole("tab", { name: "Month" })).toHaveAttribute(
      "aria-selected",
      "true",
    )
  })

  it("opens on the Statement view when asked to", async () => {
    await renderDialog(jest.fn(), { initialTab: "statement" })
    expect(screen.getByRole("tab", { name: "Statement" })).toHaveAttribute(
      "aria-selected",
      "true",
    )
  })

  it("opens the Statement view on the statement it was given, once", async () => {
    const opens = (): number =>
      (global.fetch as jest.Mock).mock.calls.filter(
        ([url]) => url === "/api/independence/spend/statements/st-1",
      ).length
    await renderDialog(jest.fn(), {
      initialTab: "statement",
      initialStatement: { id: "st-1", kind: "CARD" },
    })
    await waitFor(() => expect(opens()).toBe(1))

    // Leaving the view and coming back mounts it again: the statement is not reopened.
    fireEvent.click(screen.getByRole("tab", { name: "Month" }))
    fireEvent.click(screen.getByRole("tab", { name: "Statement" }))

    expect(await screen.findByLabelText(/card statement/i)).toBeInTheDocument()
    expect(opens()).toBe(1)
  })

  it("has no projected column", async () => {
    await renderDialog()
    expect(
      screen.queryByRole("columnheader", { name: "Projected" }),
    ).not.toBeInTheDocument()
  })

  it("opens an unrecorded category empty in a month with spend recorded", async () => {
    await renderDialog()
    expect(screen.getByLabelText("Travel manual")).toHaveValue("")
  })

  it("totals budget and actual, with the variance against the budget of the categories filled in", async () => {
    await renderDialog()
    expect(screen.getByTestId("total-actual")).toHaveTextContent("SGD 2,100")
    // Only housing has an actual: 2,100 against its 2,000 budget.
    expect(screen.getByTestId("total-actual")).toHaveAttribute(
      "title",
      "SGD 100 over budget",
    )
  })

  it("signs spend over budget and leaves an exact match uncoloured", async () => {
    await renderDialog()
    expect(screen.getByTestId("total-actual")).toHaveClass("text-loss")
    fireEvent.change(screen.getByLabelText("Housing manual"), {
      target: { value: "2000" },
    })
    expect(screen.getByTestId("total-actual")).toHaveAttribute(
      "title",
      "On budget",
    )
    expect(screen.getByTestId("total-actual")).not.toHaveClass("text-gain")
  })

  it("starts an estimated month at the system's estimate", async () => {
    sheets["2026-11"] = accountSheet({
      rows: [makeSpendSheetRow({ actual: 2500, estimated: true })],
    })
    await renderDialog()
    expect(screen.getByLabelText("Housing manual")).toHaveValue("2500")
    expect(
      screen.getByText(
        "Estimated — change what differs, then save to record it",
      ),
    ).toBeInTheDocument()
  })

  it("starts an empty month at the actual the sheet seeded from the budget", async () => {
    sheets["2026-11"] = seededSheet("2026-11")
    await renderDialog()
    expect(screen.getByLabelText("Housing manual")).toHaveValue("2000")
    expect(screen.getByLabelText("Travel manual")).toHaveValue("1000")
    expect(screen.queryByText(/^Estimated/)).not.toBeInTheDocument()
  })

  it("fetches each month's own sheet as the user steps months", async () => {
    await renderDialog()
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }))
    expect(await screen.findByText("October 2026")).toBeInTheDocument()
    expect(await screen.findByLabelText("Housing manual")).toHaveValue("2000")
    expect(sheetUrls()).toContain("/api/independence/spend/2026-10/sheet")
  })

  it("heads the columns budget, manual and total, the variance kept to the total's tooltip", async () => {
    await renderDialog()
    for (const name of ["Budget", "Manual", "Total"])
      expect(screen.getByRole("columnheader", { name })).toBeInTheDocument()
    expect(
      screen.queryByRole("columnheader", { name: "vs Budget" }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("columnheader", { name: "Card" }),
    ).not.toBeInTheDocument()
  })

  it("works out an actual typed as a sum", async () => {
    const onSaved = jest.fn()
    await renderDialog(onSaved)
    const travelInput = screen.getByLabelText("Travel manual")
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
      paidOn: null,
    })
  })

  describe("a row paid on its own day", () => {
    it("opens a row on the day the sheet says it is paid, the rest paid together", async () => {
      sheets["2026-11"] = accountSheet({
        rows: [{ ...housing, paidOn: "2026-11-05" }, travel],
      })
      await renderDialog()
      expect(screen.getByLabelText("Housing paid on")).toHaveValue("5")
      expect(screen.getByLabelText("Travel paid on")).toHaveValue("")
    })

    it("offers only the days of the month on screen", async () => {
      await renderDialog()
      const days = within(screen.getByLabelText("Housing paid on"))
        .getAllByRole("option")
        .map((o) => o.textContent)
      expect(days[0]).toBe("—")
      expect(days.slice(1)).toEqual(
        Array.from({ length: 30 }, (_, i) => String(i + 1)),
      )
    })

    it("saves a row given a day with that date, and the rest with none", async () => {
      const onSaved = jest.fn()
      await renderDialog(onSaved)
      fireEvent.change(screen.getByLabelText("Housing paid on"), {
        target: { value: "1" },
      })
      fireEvent.change(screen.getByLabelText("Travel manual"), {
        target: { value: "450" },
      })
      fireEvent.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() => expect(onSaved).toHaveBeenCalled())
      expect(savedBody().entries).toEqual([
        expect.objectContaining({
          categoryLabelId: "housing",
          paidOn: "2026-11-01",
        }),
        expect.objectContaining({ categoryLabelId: "travel", paidOn: null }),
      ])
    })

    it("offers no day until the row has an manual", async () => {
      await renderDialog()
      expect(screen.getByLabelText("Travel paid on")).toBeDisabled()
      fireEvent.change(screen.getByLabelText("Travel manual"), {
        target: { value: "450" },
      })
      expect(screen.getByLabelText("Travel paid on")).toBeEnabled()
    })

    it("saves a day cleared back to none as paid with the rest", async () => {
      sheets["2026-11"] = accountSheet({
        rows: [{ ...housing, paidOn: "2026-11-05" }],
      })
      const onSaved = jest.fn()
      await renderDialog(onSaved)
      fireEvent.change(screen.getByLabelText("Housing paid on"), {
        target: { value: "" },
      })
      fireEvent.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() => expect(onSaved).toHaveBeenCalled())
      expect(savedBody().entries).toEqual([
        expect.objectContaining({ categoryLabelId: "housing", paidOn: null }),
      ])
    })
  })

  it("saves the month's entries in the sheet's currency", async () => {
    const onSaved = jest.fn()
    await renderDialog(onSaved)
    fireEvent.change(screen.getByLabelText("Travel manual"), {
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
          paidOn: null,
        },
        {
          categoryLabelId: "travel",
          categoryName: "Travel",
          actual: 450,
          paidOn: null,
        },
      ],
      debit: preferred,
    })
  })

  it("saves every row the sheet lists, a category no longer listed included", async () => {
    sheets["2026-11"] = accountSheet({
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
    expect(screen.getByLabelText("Old category manual")).toHaveValue("75")
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(savedBody().entries.map((e) => e.categoryLabelId)).toEqual([
      "housing",
      "gone",
    ])
  })

  it.each([
    ["without a budget plan", { budgetCurrency: null }],
    ["when the plan budgets nothing", {}],
  ])(
    "records %s, each budget a dash and the total actual only",
    async (_, sheet) => {
      sheets["2026-11"] = accountSheet({
        ...sheet,
        rows: [
          makeSpendSheetRow({ budget: null, actual: null }),
          makeSpendSheetRow({ ...travel, budget: null }),
        ],
      })
      const onSaved = jest.fn()
      await renderDialog(onSaved)
      expect(screen.queryByText(/needs a budget/)).not.toBeInTheDocument()
      expect(screen.getByTestId("budget-housing")).toHaveTextContent("—")
      expect(screen.getByTestId("budget-travel")).toHaveTextContent("—")
      expect(
        screen.queryByRole("button", { name: /Use budget for/ }),
      ).not.toBeInTheDocument()
      const housingInput = screen.getByLabelText("Housing manual")
      fireEvent.focus(housingInput)
      fireEvent.change(housingInput, { target: { value: "480" } })
      fireEvent.blur(housingInput)
      expect(screen.getByTestId("total-actual")).toHaveTextContent("SGD 480")
      expect(screen.queryByText("Actual vs. Budget")).not.toBeInTheDocument()
      expect(screen.getByTestId("total-actual")).not.toHaveAttribute("title")
      fireEvent.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() => expect(onSaved).toHaveBeenCalled())
      expect(savedBody().entries).toEqual([
        expect.objectContaining({ categoryLabelId: "housing", actual: 480 }),
      ])
    },
  )

  it("will not record with no currency to record in", async () => {
    sheets["2026-11"] = accountSheet({
      currency: null,
      budgetCurrency: null,
      rows: [],
    })
    await renderDialog()
    expect(
      screen.getByText(
        "Could not tell which currency to record your spend in. Try again later.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled()
  })

  it("still records against a plan budgeted in another currency, without comparing", async () => {
    sheets["2026-11"] = accountSheet({
      currency: "USD",
      budgetCurrency: "SGD",
      account: { portfolioId: "p1", cashAssetId: "citi" },
      rows: [
        makeSpendSheetRow({ budget: null }),
        makeSpendSheetRow({ ...travel, budget: null }),
      ],
    })
    const onSaved = jest.fn()
    await renderDialog(onSaved, {
      accounts: [...accounts, { id: "citi", name: "Citi", currency: "USD" }],
    })
    expect(
      screen.getByText(
        "Spend is logged in USD, so it is not compared with your plan's SGD budget.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByTestId("budget-housing")).toHaveTextContent("—")
    expect(screen.getByTestId("total-actual")).not.toHaveAttribute("title")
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
    const travelInput = await screen.findByLabelText("Travel manual")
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
    expect(screen.getByLabelText("Travel manual")).toHaveValue("750")
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled()
  })

  it("charts recorded months on the History tab", async () => {
    await renderDialog()
    fireEvent.click(screen.getByRole("tab", { name: "History" }))
    expect(
      await screen.findByRole("list", { name: "Legend" }),
    ).toHaveTextContent("Housing")
    expect(screen.queryByLabelText("Housing manual")).not.toBeInTheDocument()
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

  it("copies a category's budget into its manual", async () => {
    await renderDialog()
    fireEvent.click(
      screen.getByRole("button", { name: "Use budget for Housing" }),
    )
    expect(screen.getByLabelText("Housing manual")).toHaveValue("2000")
    expect(screen.getByTestId("total-actual")).toHaveTextContent("SGD 2,000")
  })

  it("offers no budget copy for a category without a budget", async () => {
    sheets["2026-11"] = accountSheet({
      rows: [housing, makeSpendSheetRow({ ...travel, budget: null })],
    })
    await renderDialog()
    expect(
      screen.queryByRole("button", { name: "Use budget for Travel" }),
    ).not.toBeInTheDocument()
  })

  describe("how this works", () => {
    it("keeps the explanation closed until asked", async () => {
      await renderDialog()
      const summary = screen.getByText("How this works")
      const details = summary.closest("details")
      expect(details).not.toHaveAttribute("open")
      fireEvent.click(summary)
      expect(details).toHaveAttribute("open")
    })

    it("explains the month's single withdrawal and rows paid on their own day", async () => {
      await renderDialog()
      const details = screen.getByText("How this works").closest("details")
      const text = details?.textContent ?? ""
      expect(text).toMatch(/together as one withdrawal/)
      expect(text).toMatch(/on its own that day/)
      expect(text).toMatch(/still to come/)
      expect(text).toMatch(/on the day its budget falls due/)
    })

    it("explains Paid on from its column header", async () => {
      await renderDialog()
      fireEvent.mouseEnter(screen.getAllByText("Paid on")[0])
      expect(
        screen.getByText(/withdrawn on its own on that day/),
      ).toBeInTheDocument()
    })
  })

  it("carries no explanatory footnotes", async () => {
    sheets["2026-11"].debit = debit("dbs")
    await renderDialog()
    expect(screen.queryByText(/Saving posts/)).not.toBeInTheDocument()
    expect(
      screen.queryByText(/One figure per category/),
    ).not.toBeInTheDocument()
  })

  describe("the account expenses come from", () => {
    const patchedBody = (): unknown => {
      const call = (global.fetch as jest.Mock).mock.calls.find(
        ([url, init]) =>
          url === "/api/independence/settings" && init?.method === "PATCH",
      )
      return call && JSON.parse(call[1].body)
    }
    const positionUrls = (): string[] =>
      (global.fetch as jest.Mock).mock.calls
        .map(([url]) => url as string)
        .filter((url) => url.includes("/positions"))
    const renderStep = (
      overrides: Partial<React.ComponentProps<typeof SpendDialog>> = {},
    ): void => {
      render(
        <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
          <SpendDialog
            initialMonth="2026-11"
            sheets={[makeSpendMonthSummary()]}
            historyMonths={["2026-10", "2026-11"]}
            accounts={accounts}
            onClose={jest.fn()}
            onSaved={jest.fn()}
            {...overrides}
          />
        </SWRConfig>,
      )
    }

    beforeEach(() => {
      sheets["2026-11"].account = null
    })

    it("in zen mode asks only for the bank account, then saves it against the sole portfolio", async () => {
      renderStep()
      expect(
        await screen.findByText(
          "Which bank account do your expenses come from?",
        ),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole("table", { name: "Spend by category" }),
      ).not.toBeInTheDocument()
      expect(screen.queryByLabelText("Portfolio")).not.toBeInTheDocument()
      const account = screen.getByLabelText("Bank account")
      expect(
        within(account)
          .getAllByRole("option")
          .map((o) => o.textContent),
      ).toEqual(["Choose an account", "DBS Savings (SGD)", "OCBC (SGD)"])
      // Zen has one portfolio: there is nowhere else to look the accounts up.
      expect(positionUrls()).toEqual([])

      fireEvent.change(account, { target: { value: "ocbc" } })
      fireEvent.click(screen.getByRole("button", { name: "Use this account" }))

      expect(await screen.findByLabelText("Housing manual")).toBeInTheDocument()
      expect(patchedBody()).toEqual({
        spendAccount: { portfolioId: "p1", cashAssetId: "ocbc" },
      })
      expect(screen.getByText("From OCBC · MAIN")).toBeInTheDocument()
    })

    it("looks up where every bank account is held at once, not one after another", async () => {
      portfolios = [MAIN, JOINT]
      const pending: Array<() => void> = []
      const base = global.fetch as jest.Mock
      global.fetch = jest
        .fn()
        .mockImplementation((url: string, init) =>
          url.includes("/positions")
            ? new Promise((resolve) =>
                pending.push(() => resolve(base(url, init))),
              )
            : base(url, init),
        ) as jest.Mock
      renderStep()
      await waitFor(() =>
        expect(positionUrls()).toEqual([
          "/api/assets/dbs/positions?date=today",
          "/api/assets/ocbc/positions?date=today",
        ]),
      )
      expect(pending).toHaveLength(2)
      act(() => pending.forEach((resolve) => resolve()))
      expect(await screen.findByLabelText("Portfolio")).toBeInTheDocument()
    })

    it("offers the portfolios holding a bank account first, and only the accounts the chosen one holds or nothing holds", async () => {
      portfolios = [MAIN, JOINT]
      holders = { dbs: [{ id: "p2", code: "JOINT" }] }
      renderStep()

      const portfolio = await screen.findByLabelText("Portfolio")
      expect(
        within(portfolio)
          .getAllByRole("option")
          .map((o) => o.textContent),
      ).toEqual(["JOINT", "MAIN"])
      // Only JOINT holds a bank account, so it is the likely choice.
      expect(portfolio).toHaveValue("p2")
      const account = screen.getByLabelText("Bank account")
      expect(
        within(account)
          .getAllByRole("option")
          .map((o) => o.textContent),
      ).toEqual(["Choose an account", "DBS Savings (SGD)", "OCBC (SGD)"])

      // MAIN holds nothing: DBS is JOINT's, so only the unheld OCBC is offered.
      fireEvent.change(portfolio, { target: { value: "p1" } })
      expect(
        within(screen.getByLabelText("Bank account"))
          .getAllByRole("option")
          .map((o) => o.textContent),
      ).toEqual(["OCBC (SGD)"])
      expect(screen.getByLabelText("Bank account")).toHaveValue("ocbc")

      fireEvent.click(screen.getByRole("button", { name: "Use this account" }))
      expect(await screen.findByLabelText("Housing manual")).toBeInTheDocument()
      expect(patchedBody()).toEqual({
        spendAccount: { portfolioId: "p1", cashAssetId: "ocbc" },
      })
    })

    it("says to add a bank account when there is none, and offers no save", async () => {
      renderStep({ accounts: [] })
      expect(
        await screen.findByText("Add a bank account to record expenses"),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole("button", { name: "Use this account" }),
      ).not.toBeInTheDocument()
    })

    /** A bank account outside the month's spend currency. */
    const wise = { id: "wise", name: "Wise", currency: "NZD" }

    it("offers only the bank accounts in the month's spend currency", async () => {
      renderStep({ accounts: [...accounts, wise] })
      const account = await screen.findByLabelText("Bank account")
      expect(
        within(account)
          .getAllByRole("option")
          .map((o) => o.textContent),
      ).toEqual(["Choose an account", "DBS Savings (SGD)", "OCBC (SGD)"])
    })

    it("looks up where only the bank accounts in the spend currency are held", async () => {
      portfolios = [MAIN, JOINT]
      holders = { wise: [{ id: "p1", code: "MAIN" }] }
      renderStep({ accounts: [wise, ...accounts] })
      const portfolio = await screen.findByLabelText("Portfolio")
      expect(positionUrls()).toEqual([
        "/api/assets/dbs/positions?date=today",
        "/api/assets/ocbc/positions?date=today",
      ])
      fireEvent.change(portfolio, { target: { value: "p1" } })
      expect(
        within(screen.getByLabelText("Bank account"))
          .getAllByRole("option")
          .map((o) => o.textContent),
      ).toEqual(["Choose an account", "DBS Savings (SGD)", "OCBC (SGD)"])
    })

    it("says to add a bank account in the spend currency when none is, and offers no save", async () => {
      renderStep({ accounts: [wise] })
      expect(
        await screen.findByText("Add a SGD bank account to record expenses"),
      ).toBeInTheDocument()
      expect(screen.queryByLabelText("Bank account")).not.toBeInTheDocument()
      expect(
        screen.queryByRole("button", { name: "Use this account" }),
      ).not.toBeInTheDocument()
    })

    it("asks again when the saved account is in another currency", async () => {
      sheets["2026-11"].account = { portfolioId: "p1", cashAssetId: "wise" }
      renderStep({ accounts: [...accounts, wise] })
      expect(await screen.findByLabelText("Bank account")).toHaveValue("")
      expect(screen.queryByLabelText("Housing manual")).not.toBeInTheDocument()
      expect(
        screen.queryByRole("button", { name: "Back" }),
      ).not.toBeInTheDocument()
    })

    it("keeps the History tab open while asking for the account", async () => {
      renderStep()
      expect(await screen.findByLabelText("Bank account")).toBeInTheDocument()
      fireEvent.click(screen.getByRole("tab", { name: "History" }))
      expect(
        await screen.findByRole("list", { name: "Legend" }),
      ).toHaveTextContent("Housing")
      expect(screen.queryByLabelText("Bank account")).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole("tab", { name: "Month" }))
      expect(await screen.findByLabelText("Bank account")).toBeInTheDocument()
    })

    it("asks for the account without a budget too", async () => {
      sheets["2026-11"] = makeSpendSheet({ budgetCurrency: null })
      renderStep()
      expect(await screen.findByLabelText("Bank account")).toBeInTheDocument()
    })

    it("asks for no account while the spend currency is unknown", async () => {
      sheets["2026-11"] = makeSpendSheet({
        currency: null,
        budgetCurrency: null,
      })
      renderStep()
      expect(
        await screen.findByText(/Could not tell which currency/),
      ).toBeInTheDocument()
      expect(screen.queryByLabelText("Bank account")).not.toBeInTheDocument()
    })

    it("shows the chosen account on the form, and Change reopens the step on it", async () => {
      sheets["2026-11"].account = preferred
      await renderDialog()
      expect(screen.getByText("From DBS Savings · MAIN")).toBeInTheDocument()
      expect(screen.queryByLabelText("Bank account")).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole("button", { name: "Change" }))
      expect(await screen.findByLabelText("Bank account")).toHaveValue("dbs")
      fireEvent.click(screen.getByRole("button", { name: "Back" }))
      expect(await screen.findByLabelText("Housing manual")).toBeInTheDocument()
    })

    it("says to add a portfolio when there is none, and offers no save", async () => {
      portfolios = []
      holders = {}
      renderStep()
      expect(
        await screen.findByText("Add a portfolio to record expenses"),
      ).toBeInTheDocument()
      expect(screen.queryByLabelText("Portfolio")).not.toBeInTheDocument()
      expect(
        screen.queryByRole("button", { name: "Use this account" }),
      ).not.toBeInTheDocument()
    })

    it("closes a Change left open when the user steps to another month", async () => {
      sheets["2026-11"].account = preferred
      await renderDialog()
      fireEvent.click(screen.getByRole("button", { name: "Change" }))
      expect(await screen.findByLabelText("Bank account")).toBeInTheDocument()
      fireEvent.click(screen.getByRole("button", { name: "Previous month" }))
      expect(await screen.findByLabelText("Housing manual")).toBeInTheDocument()
      expect(screen.queryByLabelText("Bank account")).not.toBeInTheDocument()
    })

    it("debits a month from its own account, else the chosen one", async () => {
      sheets["2026-11"] = accountSheet({ debit: debit("ocbc", "p2") })
      portfolios = [MAIN, JOINT]
      const onSaved = jest.fn()
      await renderDialog(onSaved)
      expect(screen.getByText("From OCBC · JOINT")).toBeInTheDocument()
      fireEvent.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() => expect(onSaved).toHaveBeenCalled())
      expect(savedBody().debit).toEqual({
        portfolioId: "p2",
        cashAssetId: "ocbc",
      })

      fireEvent.click(screen.getByRole("button", { name: "Previous month" }))
      expect(
        await screen.findByText("From DBS Savings · MAIN"),
      ).toBeInTheDocument()
    })

    it("debits the account changed to for the month on screen", async () => {
      sheets["2026-11"] = accountSheet({ debit: debit("dbs") })
      const onSaved = jest.fn()
      await renderDialog(onSaved)
      fireEvent.click(screen.getByRole("button", { name: "Change" }))
      fireEvent.change(await screen.findByLabelText("Bank account"), {
        target: { value: "ocbc" },
      })
      fireEvent.click(screen.getByRole("button", { name: "Use this account" }))
      expect(await screen.findByText("From OCBC · MAIN")).toBeInTheDocument()
      fireEvent.click(screen.getByRole("button", { name: "Save" }))
      await waitFor(() => expect(onSaved).toHaveBeenCalled())
      expect(savedBody().debit).toEqual({
        portfolioId: "p1",
        cashAssetId: "ocbc",
      })
    })
  })

  it("reads a card statement on its own tab, with no Save and no account to debit", async () => {
    await renderDialog()

    fireEvent.click(screen.getByRole("tab", { name: "Statement" }))

    expect(screen.getByLabelText("Card statement")).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "Save" }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/^From /)).not.toBeInTheDocument()
  })
  it("says the month was saved, until a figure is changed again", async () => {
    const onSaved = jest.fn()
    await renderDialog(onSaved)

    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved November 2026",
    )

    fireEvent.change(screen.getByLabelText("Travel manual"), {
      target: { value: "5" },
    })
    expect(screen.queryByText("Saved November 2026")).not.toBeInTheDocument()
  })

  it("opens a category's card lines over the month, closing back to it", async () => {
    sheets["2026-11"] = accountSheet({
      rows: [
        housing,
        makeSpendSheetRow({
          ...travel,
          actual: 33,
          typed: null,
          cardTotal: 33,
        }),
      ],
    })
    const serve = global.fetch as jest.Mock
    global.fetch = jest.fn((url: string, init) =>
      url.includes("/spend/statements/lines")
        ? ok({
            total: 33,
            data: [
              {
                lastFour: "1111",
                date: "2026-11-02",
                description: "CAFE",
                amount: 40,
              },
              {
                lastFour: null,
                date: "2026-11-05",
                description: "REFUND",
                amount: -7,
              },
            ],
          })
        : serve(url, init),
    ) as jest.Mock
    await renderDialog()

    fireEvent.click(
      screen.getByRole("button", { name: "Card lines for Travel" }),
    )

    const lines = await screen.findByRole("dialog", {
      name: "Travel on card, November 2026",
    })
    expect(await within(lines).findByText("CAFE")).toBeInTheDocument()
    expect(within(lines).getByText("card 1111")).toBeInTheDocument()
    expect(within(lines).getByText("REFUND")).toBeInTheDocument()
    expect(
      within(lines).getByRole("row", { name: /Card total/ }),
    ).toHaveTextContent("SGD 33")
    expect(
      (global.fetch as jest.Mock).mock.calls.map(([url]) => url),
    ).toContain(
      "/api/independence/spend/statements/lines?month=2026-11&category=travel",
    )

    fireEvent.click(within(lines).getByRole("button", { name: "Close" }))
    expect(
      screen.queryByRole("dialog", { name: "Travel on card, November 2026" }),
    ).not.toBeInTheDocument()
    expect(screen.getByLabelText("Housing manual")).toBeInTheDocument()
  })
})
