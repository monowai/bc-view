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
import StatementTab from "../StatementTab"
import type { SpendSheetRow, StatementProposal } from "types/independence"
import { makeSpendSheet, makeSpendSheetRow } from "@test-fixtures/independence"

const line = (
  date: string,
  merchantKey: string,
  amount: number,
  category: string | null,
): StatementProposal["cards"][number]["lines"][number] => ({
  date,
  description: `${merchantKey} 0001`,
  amount,
  credit: false,
  merchantKey,
  merchant: null,
  category,
})

const proposal: StatementProposal = {
  issuer: "Example Bank",
  statementDate: "2026-11-15",
  paymentDueDate: null,
  currency: "SGD",
  cards: [
    {
      lastFour: "1111",
      subTotal: 65.1,
      lines: [
        line("2026-10-14", "CAFE", 10.1, "Food"),
        line("2026-11-02", "CAFE", 40, "Food"),
        line("2026-11-04", "MYSTERY", 15, null),
      ],
    },
  ],
}

const categories = [
  {
    id: "food",
    ownerId: "u",
    name: "Food",
    description: "Groceries",
    sortOrder: 1,
  },
  { id: "transport", ownerId: "u", name: "Transport", sortOrder: 2 },
]

const ok = (body: unknown): Promise<unknown> =>
  Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) })

let read: () => Promise<unknown>
let record: () => Promise<unknown>
let lookup: () => Promise<unknown>
let categoriesFail = false
let sheetCurrency = "SGD"
let noBudget = false
let cardFood = false

/** The month's form: the labels, then Housing, a category only the budget holds. */
const sheetRows = (month: string): SpendSheetRow[] =>
  noBudget
    ? []
    : [
        makeSpendSheetRow({
          categoryLabelId: "food",
          categoryName: "Food",
          actual: month === "2026-11" ? 30 : null,
          typed: month === "2026-11" ? 30 : null,
          cardTotal: cardFood && month === "2026-11" ? 25 : null,
        }),
        makeSpendSheetRow({
          categoryLabelId: "transport",
          categoryName: "Transport",
          budget: null,
          actual: null,
        }),
        makeSpendSheetRow({
          categoryLabelId: "housing",
          categoryName: "Housing",
          budget: 1500,
          actual: null,
        }),
      ]

beforeEach(() => {
  read = () => ok(proposal)
  record = () =>
    ok({ recorded: 3, updated: 0, skipped: 0, months: ["2026-10", "2026-11"] })
  lookup = () => ok({ data: [] })
  sheetCurrency = "SGD"
  categoriesFail = false
  noBudget = false
  cardFood = false
  global.fetch = jest
    .fn()
    .mockImplementation((url: string, init?: RequestInit) => {
      if (url === "/api/independence/categories")
        return categoriesFail
          ? Promise.resolve({
              ok: false,
              status: 500,
              json: () => Promise.resolve({}),
            })
          : ok({ data: categories })
      if (url === "/api/agent/statement") return read()
      if (url === "/api/independence/spend/statements")
        return init?.method === "POST" ? record() : ok({ data: [] })
      if (url === "/api/independence/spend/statements/recorded") return lookup()
      const month = /spend\/(\d{4}-\d{2})\/sheet$/.exec(url)?.[1]
      if (month)
        return ok(
          makeSpendSheet({
            month,
            currency: sheetCurrency,
            rows: sheetRows(month),
          }),
        )
      return ok({ data: [] })
    }) as jest.Mock
})

const readStatement = async (): Promise<void> => {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <StatementTab />
    </SWRConfig>,
  )
  const file = new File(["%PDF-"], "statement.pdf", { type: "application/pdf" })
  fireEvent.change(screen.getByLabelText(/card statement/i), {
    target: { files: [file] },
  })
  fireEvent.click(await screen.findByRole("button", { name: "Read statement" }))
}

const sent = (): FormData =>
  (global.fetch as jest.Mock).mock.calls.find(
    ([url]) => url === "/api/agent/statement",
  )[1].body

const textOf = (blob: Blob): Promise<string> =>
  new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.readAsText(blob)
  })

describe("StatementTab", () => {
  it("sends the statement with the user's categories, as JSON, to be read", async () => {
    await readStatement()
    await screen.findByText("November 2026")

    const body = sent()
    expect((body.get("file") as File).name).toBe("statement.pdf")
    const part = body.get("categories") as Blob
    expect(part.type).toBe("application/json")
    expect(JSON.parse(await textOf(part))).toEqual([
      { name: "Food", description: "Groceries" },
      { name: "Transport" },
      { name: "Housing" },
    ])
  })

  it("sets what was typed and the card total so far against the spend read, and proposes what the read adds", async () => {
    await readStatement()

    const november = await screen.findByRole("region", {
      name: "November 2026",
    })
    for (const header of ["Budget", "Typed", "Card", "Read", "Change"])
      expect(
        within(november).getByRole("columnheader", { name: header }),
      ).toBeInTheDocument()
    const food = within(november).getByRole("row", { name: /Food/ })
    expect(food).toHaveTextContent("SGD 2,000.00")
    expect(food).toHaveTextContent("SGD 30.00")
    expect(food).toHaveTextContent("SGD 40.00")
    expect(food).toHaveTextContent("+SGD 40.00")
    const total = within(november).getByRole("row", { name: /Total/ })
    expect(total).toHaveTextContent("SGD 2,000.00")
    expect(total).not.toHaveTextContent("SGD 3,500.00")
    expect(november).toHaveTextContent(
      "Budget for the whole month: SGD 3,500.00",
    )
    expect(november).toHaveTextContent("Lines dated 2–4 Nov")
    expect(november).toHaveTextContent("Not placed: SGD 15.00")
    const october = screen.getByRole("region", { name: "October 2026" })
    expect(
      within(october).getByRole("row", { name: /Food/ }),
    ).toHaveTextContent("+SGD 10.10")
  })

  it("offers a category only the budget holds", async () => {
    await readStatement()
    await screen.findByText("November 2026")

    fireEvent.change(screen.getByLabelText("Category for MYSTERY 0001"), {
      target: { value: "Housing" },
    })

    expect(
      screen.getAllByRole("group").map((g) => g.getAttribute("aria-label")),
    ).toEqual(["Food", "Housing"])
  })

  it("groups the transactions by category, unplaced first", async () => {
    await readStatement()

    const groups = await screen.findAllByRole("group")
    expect(groups.map((g) => g.getAttribute("aria-label"))).toEqual([
      "Not placed",
      "Food",
    ])
    expect(groups[1]).toHaveTextContent("CAFE 0001")
    expect(groups[1]).toHaveTextContent("SGD 50.10")
  })

  it("moves a merchant's spend into the category the user picks, the groups keeping their order", async () => {
    await readStatement()
    await screen.findByText("November 2026")

    fireEvent.change(screen.getByLabelText("Category for MYSTERY 0001"), {
      target: { value: "Transport" },
    })

    const november = screen.getByRole("region", { name: "November 2026" })
    expect(
      within(november).getByRole("row", { name: /Transport/ }),
    ).toHaveTextContent("+SGD 15.00")
    expect(november).not.toHaveTextContent("Not placed")
    expect(
      screen.getAllByRole("group").map((g) => g.getAttribute("aria-label")),
    ).toEqual(["Food", "Transport"])
  })

  it("leaves an ignored transaction out of every month, in a group of its own", async () => {
    await readStatement()
    await screen.findByText("November 2026")

    fireEvent.click(screen.getByLabelText("Ignore CAFE 0001 of 2026-11-02"))

    const november = screen.getByRole("region", { name: "November 2026" })
    expect(within(november).queryByRole("row", { name: /Food/ })).toBeNull()
    const ignored = screen.getByRole("group", { name: "Ignored" })
    expect(ignored).toHaveTextContent("CAFE 0001")
    expect(ignored).toHaveTextContent("SGD 40.00")

    fireEvent.click(screen.getByLabelText("Ignore CAFE 0001 of 2026-11-02"))

    expect(
      within(november).getByRole("row", { name: /Food/ }),
    ).toHaveTextContent("SGD 40.00")
    expect(screen.queryByRole("group", { name: "Ignored" })).toBeNull()
  })

  it("proposes only what the read adds to a card total recorded before", async () => {
    cardFood = true
    await readStatement()

    const november = await screen.findByRole("region", {
      name: "November 2026",
    })
    const food = within(november).getByRole("row", { name: /Food/ })
    expect(food).toHaveTextContent("SGD 25.00")
    expect(food).toHaveTextContent("+SGD 15.00")
  })

  it("starts a read from how its lines were recorded before", async () => {
    lookup = () =>
      ok({
        data: [
          {
            recorded: true,
            categoryLabelId: "food",
            categoryName: "Food",
            ignored: false,
          },
          {
            recorded: true,
            categoryLabelId: "food",
            categoryName: "Food",
            ignored: false,
          },
          {
            recorded: true,
            categoryLabelId: "housing",
            categoryName: "Housing",
            ignored: false,
          },
        ],
      })
    await readStatement()

    expect(
      await screen.findByText(/3 lines were recorded before/),
    ).toBeInTheDocument()
    expect(screen.getByLabelText("Category for MYSTERY 0001")).toHaveValue(
      "Housing",
    )
  })

  it("says a category counts the larger of what was typed and its card total, and recording again applies changes", async () => {
    await readStatement()

    expect(
      await screen.findByText(
        /the larger of what you typed and its card total/,
      ),
    ).toHaveTextContent("Record again to apply a changed category or ignore.")
    expect(screen.queryByRole("button", { name: /Confirm/ })).toBeNull()
  })

  it("does not compare a month whose spend is kept in another currency", async () => {
    sheetCurrency = "NZD"
    await readStatement()

    const november = await screen.findByRole("region", {
      name: "November 2026",
    })
    expect(
      await within(november).findByText(/statement is in SGD/),
    ).toBeInTheDocument()
    expect(november).not.toHaveTextContent("+SGD")
  })

  it("says why a statement could not be read", async () => {
    read = () =>
      Promise.resolve({
        ok: false,
        status: 422,
        json: () =>
          Promise.resolve({
            message:
              "This is a bank account statement: only card statements are read",
          }),
      })

    await readStatement()

    expect(
      await screen.findByText(/only card statements are read/),
    ).toBeInTheDocument()
  })

  it("reads nothing while the user's categories cannot be loaded", async () => {
    categoriesFail = true
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StatementTab />
      </SWRConfig>,
    )
    fireEvent.change(screen.getByLabelText(/card statement/i), {
      target: {
        files: [new File(["%PDF-"], "s.pdf", { type: "application/pdf" })],
      },
    })

    expect(
      await screen.findByText(/Could not load your categories/),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Read statement" }),
    ).toBeDisabled()
  })

  it("reads nothing, and says why, while the user has no expense category", async () => {
    noBudget = true
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StatementTab />
      </SWRConfig>,
    )
    fireEvent.change(screen.getByLabelText(/card statement/i), {
      target: {
        files: [new File(["%PDF-"], "s.pdf", { type: "application/pdf" })],
      },
    })

    expect(
      await screen.findByText(/Add an expense category/),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Read statement" }),
    ).toBeDisabled()
  })

  it("says how many of a month's lines were read without an amount", async () => {
    read = () =>
      ok({
        ...proposal,
        cards: [
          {
            lastFour: "1111",
            subTotal: null,
            lines: [
              line("2026-11-02", "CAFE", 40, "Food"),
              { ...line("2026-11-03", "BAKERY", 0, "Food"), amount: null },
            ],
          },
        ],
      })
    await readStatement()

    expect(
      await screen.findByText(/1 line read without an amount/),
    ).toBeInTheDocument()
    expect(screen.getByText("No amount")).toBeInTheDocument()
  })

  it("clears the last read when another file is chosen", async () => {
    await readStatement()
    await screen.findByText("November 2026")

    fireEvent.change(screen.getByLabelText(/card statement/i), {
      target: {
        files: [new File(["%PDF-"], "next.pdf", { type: "application/pdf" })],
      },
    })

    await waitFor(() =>
      expect(screen.queryByText("November 2026")).not.toBeInTheDocument(),
    )
    expect(screen.queryByText(/Nothing is saved/)).not.toBeInTheDocument()
  })

  it("shows each line's merchant key beside its name, so two of one name can be told apart", async () => {
    read = () =>
      ok({
        ...proposal,
        cards: [
          {
            lastFour: "1111",
            subTotal: null,
            lines: [
              {
                ...line("2026-11-02", "RIDE TRIP", 10, "Transport"),
                merchant: "Ride Co",
              },
              {
                ...line("2026-11-03", "RIDE EATS", 20, "Food"),
                merchant: "Ride Co",
              },
            ],
          },
        ],
      })

    await readStatement()

    const transport = await screen.findByRole("group", { name: "Transport" })
    expect(transport).toHaveTextContent("RIDE TRIP")
    expect(screen.getByRole("group", { name: "Food" })).toHaveTextContent(
      "RIDE EATS",
    )
  })

  it("records the statement as reviewed, each line once, and says what was recorded", async () => {
    await readStatement()
    await screen.findByText("November 2026")
    fireEvent.change(screen.getByLabelText("Category for MYSTERY 0001"), {
      target: { value: "Housing" },
    })

    fireEvent.click(screen.getByRole("button", { name: "Record statement" }))

    expect(await screen.findByText(/Recorded 3 lines/)).toBeInTheDocument()
    const [, init] = (global.fetch as jest.Mock).mock.calls.find(
      ([url, sent]) =>
        url === "/api/independence/spend/statements" && sent?.method === "POST",
    )
    const body = JSON.parse(init.body)
    expect(body.currency).toBe("SGD")
    expect(body.lines).toContainEqual({
      lastFour: "1111",
      date: "2026-11-04",
      description: "MYSTERY 0001",
      amount: 15,
      categoryLabelId: "housing",
      categoryName: "Housing",
      ignored: false,
    })
  })

  it("records again after a change, and says how many recorded lines it updated", async () => {
    await readStatement()
    await screen.findByText("November 2026")
    fireEvent.click(screen.getByRole("button", { name: "Record statement" }))
    await screen.findByText(/Recorded 3 lines/)
    record = () =>
      ok({ recorded: 0, updated: 1, skipped: 2, months: ["2026-11"] })

    fireEvent.change(screen.getByLabelText("Category for MYSTERY 0001"), {
      target: { value: "Housing" },
    })
    expect(screen.queryByText(/Recorded 3 lines/)).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Record statement" }))

    expect(
      await screen.findByText("Recorded 0 lines, updated 1, 2 unchanged."),
    ).toBeInTheDocument()
  })

  it("says why a statement could not be recorded", async () => {
    record = () =>
      Promise.resolve({
        ok: false,
        status: 400,
        text: () =>
          Promise.resolve(
            JSON.stringify({
              message:
                "Spend is recorded in NZD; a SGD statement cannot be added",
            }),
          ),
      })
    await readStatement()
    await screen.findByText("November 2026")

    fireEvent.click(screen.getByRole("button", { name: "Record statement" }))

    expect(
      await screen.findByText(/Spend is recorded in NZD/),
    ).toBeInTheDocument()
  })
})
