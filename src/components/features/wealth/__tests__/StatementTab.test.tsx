import React from "react"
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { SWRConfig } from "swr"
import "@testing-library/jest-dom"
import StatementTab from "../StatementTab"
import type {
  SpendSheetRow,
  StatementLineRecord,
  StatementProposal,
  StatementRecordRequest,
} from "types/independence"
import {
  makeSpendSheet,
  makeSpendSheetRow,
  makeStatementLineRecord,
} from "@test-fixtures/independence"

// jsdom has no Web Crypto: every file dropped hashes to this.
const mockFileHash = "f".repeat(64)
jest.mock("@lib/fileHash", () => ({
  fileHash: () => Promise.resolve(mockFileHash),
}))

/** The button that records the review: it saves progress until every line is confirmed. */
const RECORD = /^(Record statement|Record transactions|Save progress)$/
const FOOD_CHOICE =
  "Non-statement spend for Food: is it the same as the card's?"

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
let foodCard: number | null = null
let foodTyped = 30
let listed: unknown[] = []
let listing: () => Promise<unknown>
let continued: () => Promise<unknown>

/** The month's form: the labels, then Housing, a category only the budget holds. */
const sheetRows = (month: string): SpendSheetRow[] =>
  noBudget
    ? []
    : [
        makeSpendSheetRow({
          categoryLabelId: "food",
          categoryName: "Food",
          actual: month === "2026-11" ? foodTyped : null,
          typed: month === "2026-11" ? foodTyped : null,
          cardTotal: month === "2026-11" ? foodCard : null,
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
    ok({
      recorded: 3,
      updated: 0,
      skipped: 0,
      months: ["2026-10", "2026-11"],
      unconfirmed: 0,
    })
  lookup = () => ok({ data: [] })
  sheetCurrency = "SGD"
  categoriesFail = false
  noBudget = false
  foodCard = null
  foodTyped = 30
  listed = []
  listing = () => ok({ data: listed })
  continued = () =>
    ok({
      issuer: "Example Bank",
      statementDate: "2026-11-15",
      currency: "SGD",
      lines: [
        {
          lastFour: "1111",
          date: "2026-11-02",
          description: "CAFE 0001",
          amount: 40,
          merchantKey: "CAFE",
        },
        {
          lastFour: "1111",
          date: "2026-11-04",
          description: "MYSTERY 0001",
          amount: -15,
          merchantKey: "MYSTERY",
        },
      ],
    })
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
      if (url === "/api/currencies")
        return ok({ data: [{ code: "NZD" }, { code: "SGD" }] })
      if (url === "/api/agent/statement") return read()
      if (url === "/api/independence/spend/statements")
        return init?.method === "POST" ? record() : listing()
      if (url === "/api/cash/statements/preview")
        return ok({
          data: {
            lines: [],
            balance: { recorded: 0, after: 0, closing: null, gap: null },
          },
        })
      if (url === "/api/independence/spend/statements/recorded") return lookup()
      if (url === "/api/independence/spend/statements/s1") return continued()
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

const readStatement = async (actionSlot?: HTMLElement): Promise<void> => {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <StatementTab accounts={[]} actionSlot={actionSlot} />
    </SWRConfig>,
  )
  await uploadAndRead("statement.pdf")
}

const uploadAndRead = async (name: string): Promise<void> => {
  const file = new File(["%PDF-"], name, { type: "application/pdf" })
  fireEvent.change(screen.getByLabelText(/card statement/i), {
    target: { files: [file] },
  })
  fireEvent.click(await screen.findByRole("button", { name: "Read statement" }))
}

const sent = (): FormData =>
  (global.fetch as jest.Mock).mock.calls.find(
    ([url]) => url === "/api/agent/statement",
  )[1].body

/** What the review was recorded with. */
const recordedBody = (): StatementRecordRequest => {
  const [, init] = (global.fetch as jest.Mock).mock.calls.find(
    ([url, sent]) =>
      url === "/api/independence/spend/statements" && sent?.method === "POST",
  )
  return JSON.parse(init.body)
}

/** A line recorded before in a category. */
const asRecorded = (
  more: Partial<StatementLineRecord> = {},
): StatementLineRecord =>
  makeStatementLineRecord({
    recorded: true,
    categoryLabelId: "food",
    categoryName: "Food",
    ...more,
  })
const housing = { categoryLabelId: "housing", categoryName: "Housing" }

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

  it("sets each category's manual spend plus its card total, this statement's spend in it, against its budget", async () => {
    await readStatement()

    const november = await screen.findByRole("region", {
      name: "November 2026",
    })
    for (const header of ["Budget", "Non-statement", "Card", "Total", "Left"])
      expect(
        within(november).getByRole("columnheader", { name: header }),
      ).toBeInTheDocument()
    for (const gone of ["Typed", "Read", "Change"])
      expect(
        within(november).queryByRole("columnheader", { name: gone }),
      ).toBeNull()
    const food = within(november).getByRole("row", { name: /^Food/ })
    expect(food).toHaveTextContent(
      "SGD 2,000.00SGD 30.00SGD 40.00SGD 70.00SGD 1,930.00",
    )
    const total = within(november).getByRole("row", { name: /^Total/ })
    expect(total).toHaveTextContent("SGD 2,000.00")
    expect(total).toHaveTextContent("SGD 1,930.00")
    expect(total).not.toHaveTextContent("SGD 3,500.00")
    expect(november).toHaveTextContent(
      "Budget for the whole month: SGD 3,500.00",
    )
    expect(november).toHaveTextContent("Lines dated 2–4 Nov")
    expect(november).toHaveTextContent("Not placed: SGD 15.00")
    const october = screen.getByRole("region", { name: "October 2026" })
    const octoberFood = within(october).getByRole("row", { name: /^Food/ })
    expect(octoberFood).toHaveTextContent("—")
    expect(octoberFood).toHaveTextContent("SGD 2,000.00")
  })

  it("asks what a manual figure was where the statement adds card spend to it, and records the answer", async () => {
    foodTyped = 100
    await readStatement()
    const november = await screen.findByRole("region", {
      name: "November 2026",
    })
    const october = screen.getByRole("region", { name: "October 2026" })
    expect(within(october).queryByLabelText(FOOD_CHOICE)).toBeNull()

    fireEvent.change(within(november).getByLabelText(FOOD_CHOICE), {
      target: { value: "COVER" },
    })
    fireEvent.click(screen.getByRole("button", { name: RECORD }))

    await screen.findByRole("status")
    expect(recordedBody().manual).toEqual([
      { month: "2026-11", categoryLabelId: "food", choice: "COVER" },
    ])
  })

  it("shows how the manual figure, total and what is left change as the user says what it was", async () => {
    await readStatement()
    const november = await screen.findByRole("region", {
      name: "November 2026",
    })
    const food = (): HTMLElement =>
      within(november).getByRole("row", { name: /^Food/ })
    expect(food()).toHaveTextContent("SGD 70.00SGD 1,930.00")

    fireEvent.change(within(november).getByLabelText(FOOD_CHOICE), {
      target: { value: "REPLACE" },
    })

    expect(within(food()).getByText("SGD 30.00").tagName).toBe("S")
    expect(food()).toHaveTextContent("SGD 0.00SGD 40.00SGD 40.00SGD 1,960.00")
    const total = within(november).getByRole("row", { name: /^Total/ })
    expect(total).toHaveTextContent("SGD 2,000.00SGD 0.00SGD 40.00")

    fireEvent.change(within(november).getByLabelText(FOOD_CHOICE), {
      target: { value: "KEEP" },
    })

    expect(food().querySelector("s")).toBeNull()
    expect(food()).toHaveTextContent("SGD 70.00SGD 1,930.00")
  })

  it("asks whether the user's own figure is the same spending, naming the figure even once it is replaced", async () => {
    await readStatement()
    const november = await screen.findByRole("region", {
      name: "November 2026",
    })
    const question =
      "You already have SGD 30.00 for Food that did not come from a statement. Is it the same spending as the card's?"
    expect(november).toHaveTextContent(question)

    fireEvent.change(within(november).getByLabelText(FOOD_CHOICE), {
      target: { value: "REPLACE" },
    })

    expect(november).toHaveTextContent(question)
  })

  it("offers covering part of a manual figure only while the card spend is less than it", async () => {
    await readStatement()
    const november = await screen.findByRole("region", {
      name: "November 2026",
    })
    const choice = within(november).getByLabelText(FOOD_CHOICE)

    expect(
      within(choice)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual([
      "No, it is separate: keep both",
      "Yes, all of it: use the card spend",
    ])
  })

  it("puts the Record button in the place it is given, such as the dialog's footer", async () => {
    const footer = document.createElement("div")
    document.body.appendChild(footer)

    await readStatement(footer)
    await screen.findByText("November 2026")

    expect(
      within(footer).getByRole("button", { name: RECORD }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole("button", { name: RECORD })).toHaveLength(1)
    footer.remove()
  })

  it("lists the newest month first", async () => {
    await readStatement()
    await screen.findByRole("region", { name: "November 2026" })

    expect(
      screen
        .getAllByRole("region")
        .map((r) => r.getAttribute("aria-labelledby"))
        .filter((id) => id?.startsWith("statement-")),
    ).toEqual(["statement-2026-11", "statement-2026-10"])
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
    const transport = within(november).getByRole("row", { name: /^Transport/ })
    expect(transport).toHaveTextContent("SGD 2,100.00")
    expect(transport).toHaveTextContent("—")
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
    expect(within(november).queryByRole("row", { name: /^Food/ })).toBeNull()
    const ignored = screen.getByRole("group", { name: "Ignored" })
    expect(ignored).toHaveTextContent("CAFE 0001")
    expect(ignored).toHaveTextContent("SGD 40.00")

    fireEvent.click(screen.getByLabelText("Ignore CAFE 0001 of 2026-11-02"))

    expect(
      within(november).getByRole("row", { name: /^Food/ }),
    ).toBeInTheDocument()
    expect(screen.queryByRole("group", { name: "Ignored" })).toBeNull()
  })

  it("adds the card total recorded to the manual spend, an overspent budget shown as a loss", async () => {
    foodCard = 1990
    await readStatement()

    const november = await screen.findByRole("region", {
      name: "November 2026",
    })
    const food = within(november).getByRole("row", { name: /^Food/ })
    expect(food).toHaveTextContent("SGD 2,030.00")
    expect(food).toHaveTextContent("SGD 2,060.00")
    expect(within(food).getByText("-SGD 60.00")).toHaveClass("text-loss")
  })

  it("starts a read from how its lines were recorded before", async () => {
    lookup = () =>
      ok({
        data: [asRecorded(), asRecorded(), asRecorded(housing)],
      })
    await readStatement()

    expect(
      await screen.findByLabelText("Category for MYSTERY 0001"),
    ).toHaveValue("Housing")
    expect(screen.queryByText(/were recorded before/)).toBeNull()
  })

  it("counts a recorded statement's spend in the card total once, and follows the review as it changes", async () => {
    foodCard = 40
    const confirmed = asRecorded({ confirmed: true, counted: true })
    lookup = () =>
      ok({
        data: [
          confirmed,
          confirmed,
          asRecorded({ ...housing, confirmed: true, counted: true }),
        ],
      })
    await readStatement()
    const november = await screen.findByRole("region", {
      name: "November 2026",
    })
    const food = (): HTMLElement =>
      within(november).getByRole("row", { name: /^Food/ })
    expect(food()).toHaveTextContent("SGD 30.00SGD 40.00SGD 70.00")

    fireEvent.click(screen.getByLabelText("Ignore CAFE 0001 of 2026-11-02"))

    expect(within(november).queryByRole("row", { name: /^Food/ })).toBeNull()
  })

  it("heads a read with its statement alone, transactions before the months and Record last", async () => {
    await readStatement()

    expect(
      await screen.findByText(
        "Example Bank · statement of 2026-11-15 · 1 card",
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText("A line counts once, in the month it is dated."),
    ).toBeInTheDocument()
    expect(screen.queryByText(/the larger of/)).toBeNull()
    const transactions = screen.getByRole("region", { name: "Transactions" })
    const november = screen.getByRole("region", { name: "November 2026" })
    const recordButton = screen.getByRole("button", { name: RECORD })
    const follows = (a: Element, b: Element): boolean =>
      (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    expect(follows(transactions, november)).toBe(true)
    expect(follows(november, recordButton)).toBe(true)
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
    expect(within(november).queryByRole("table")).toBeNull()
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

  it("asks consent when svc-agent finds a PDF is a scan, then sends it with consent", async () => {
    const refused = {
      ok: false,
      status: 422,
      json: () =>
        Promise.resolve({
          code: "image-consent-required",
          message: "An image of a statement is sent whole",
        }),
    }
    read = jest
      .fn()
      .mockResolvedValueOnce(refused)
      .mockImplementation(() => ok(proposal))

    await readStatement()

    expect(
      await screen.findByText(
        /whole page will be sent to a third-party AI service/i,
      ),
    ).toBeInTheDocument()
    expect(screen.queryByRole("alert")).toBeNull()
    const send = screen.getByRole("button", { name: "Send image to be read" })
    expect(send).toBeDisabled()

    fireEvent.click(
      screen.getByRole("checkbox", { name: /blacked out my name/i }),
    )
    fireEvent.click(send)
    await screen.findByText("November 2026")

    const calls = (global.fetch as jest.Mock).mock.calls.filter(
      ([url]) => url === "/api/agent/statement",
    )
    expect(calls).toHaveLength(2)
    expect((calls[0][1].body as FormData).get("consent")).toBeNull()
    expect((calls[1][1].body as FormData).get("consent")).toBe("true")
  })

  it("asks consent for an image before uploading it at all", async () => {
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StatementTab accounts={[]} />
      </SWRConfig>,
    )
    const image = new File(["png"], "statement.png", { type: "image/png" })
    fireEvent.change(screen.getByLabelText(/card statement/i), {
      target: { files: [image] },
    })

    const send = await screen.findByRole("button", {
      name: "Send image to be read",
    })
    expect(
      screen.getByRole("button", { name: "Read statement" }),
    ).toBeDisabled()
    fireEvent.click(
      screen.getByRole("checkbox", { name: /blacked out my name/i }),
    )
    fireEvent.click(send)
    await screen.findByText("November 2026")

    const calls = (global.fetch as jest.Mock).mock.calls.filter(
      ([url]) => url === "/api/agent/statement",
    )
    expect(calls).toHaveLength(1)
    expect((calls[0][1].body as FormData).get("consent")).toBe("true")
  })

  it("reads nothing while the user's categories cannot be loaded", async () => {
    categoriesFail = true
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StatementTab accounts={[]} />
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
        <StatementTab accounts={[]} />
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

  it("shows only the statement under review, and Back returns to the first screen", async () => {
    await readStatement()
    await screen.findByText("November 2026")

    expect(screen.queryByLabelText(/card statement/i)).toBeNull()
    expect(screen.getByTitle("Card statement")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Read statement" })).toBeNull()
    expect(
      screen.queryByRole("heading", { name: "Recorded statements" }),
    ).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Back" }))

    expect(screen.queryByText("November 2026")).not.toBeInTheDocument()
    expect(screen.getByLabelText(/card statement/i)).toBeInTheDocument()
    expect(
      await screen.findByRole("heading", { name: "Recorded statements" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Read statement" }),
    ).toBeDisabled()
  })

  it("drops the image consent ask when a recorded statement is continued instead", async () => {
    listed = [
      {
        id: "s1",
        kind: "BANK",
        issuer: "Example Bank",
        statementDate: "2026-11-15",
        currency: "SGD",
        createdAt: "2026-12-01T00:00:00Z",
        lines: 2,
        total: 25,
        months: ["2026-11"],
      },
    ]
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StatementTab accounts={[]} />
      </SWRConfig>,
    )
    const image = new File(["png"], "statement.png", { type: "image/png" })
    fireEvent.change(screen.getByLabelText(/card statement/i), {
      target: { files: [image] },
    })
    await screen.findByRole("button", { name: "Send image to be read" })

    fireEvent.click(
      await screen.findByRole("button", { name: /Continue statement/ }),
    )
    const back = await screen.findByRole("button", { name: "Back" })
    expect(
      screen.queryByRole("button", { name: "Send image to be read" }),
    ).toBeNull()

    fireEvent.click(back)
    expect(screen.getByLabelText(/card statement/i)).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "Send image to be read" }),
    ).toBeNull()
  })

  it("continues a recorded statement from its recorded lines, reading no file", async () => {
    listed = [
      {
        id: "s1",
        kind: "CARD",
        issuer: "Example Bank",
        statementDate: "2026-11-15",
        currency: "SGD",
        createdAt: "2026-12-01T00:00:00Z",
        lines: 2,
        total: 25,
        months: ["2026-11"],
      },
    ]
    lookup = () =>
      ok({
        data: [asRecorded(), asRecorded(housing)],
      })
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StatementTab accounts={[]} />
      </SWRConfig>,
    )

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Continue statement Example Bank · 2026-11-15",
      }),
    )

    expect(
      await screen.findByLabelText("Category for MYSTERY 0001"),
    ).toHaveValue("Housing")
    expect(screen.getByRole("group", { name: "Housing" })).toHaveTextContent(
      "-SGD 15.00",
    )
    expect(screen.queryByText(/Drop a card statement/)).toBeNull()
    expect(screen.getByTitle("Card statement")).toBeInTheDocument()
    expect(
      (global.fetch as jest.Mock).mock.calls.some(
        ([url]) => url === "/api/agent/statement",
      ),
    ).toBe(false)
    const [, init] = (global.fetch as jest.Mock).mock.calls.find(
      ([url]) => url === "/api/independence/spend/statements/recorded",
    )
    expect(JSON.parse(init.body).lines[1]).toMatchObject({
      merchantKey: "MYSTERY",
      amount: -15,
    })
    expect(JSON.parse(init.body).statementId).toBe("s1")

    fireEvent.click(screen.getByRole("button", { name: RECORD }))
    await screen.findByRole("status")
    expect(recordedBody().statementId).toBe("s1")
    expect(recordedBody().fileHash).toBeUndefined()
  })

  it("reads no file recorded before, asking for its statement to be deleted first", async () => {
    listed = [
      {
        id: "s1",
        kind: "CARD",
        issuer: "Example Bank",
        statementDate: "2026-11-15",
        currency: "SGD",
        createdAt: "2026-12-01T00:00:00Z",
        lines: 2,
        total: 25,
        months: ["2026-11"],
        fileHash: mockFileHash,
      },
    ]
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StatementTab accounts={[]} />
      </SWRConfig>,
    )
    await screen.findByRole("button", {
      name: "Continue statement Example Bank · 2026-11-15",
    })
    fireEvent.change(screen.getByLabelText(/card statement/i), {
      target: {
        files: [
          new File(["%PDF-"], "statement.pdf", { type: "application/pdf" }),
        ],
      },
    })
    const readButton = await screen.findByRole("button", {
      name: "Read statement",
    })
    await waitFor(() => expect(readButton).toBeEnabled())
    fireEvent.click(readButton)

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This statement is already recorded: Example Bank · 2026-11-15. Delete it below to read it again.",
    )
    expect(
      (global.fetch as jest.Mock).mock.calls.some(
        ([url]) => url === "/api/agent/statement",
      ),
    ).toBe(false)
  })

  it("reads nothing until the recorded statements are known, so a recorded file is not read", async () => {
    let release: (body: unknown) => void = () => undefined
    listing = () =>
      new Promise((resolve) => {
        release = (body) =>
          resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve(body),
          })
      })
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StatementTab accounts={[]} />
      </SWRConfig>,
    )
    fireEvent.change(screen.getByLabelText(/card statement/i), {
      target: {
        files: [
          new File(["%PDF-"], "statement.pdf", { type: "application/pdf" }),
        ],
      },
    })
    const readButton = await screen.findByRole("button", {
      name: "Read statement",
    })
    await waitFor(() =>
      expect(
        (global.fetch as jest.Mock).mock.calls.some(([url]) =>
          /spend\/\d{4}-\d{2}\/sheet$/.test(url),
        ),
      ).toBe(true),
    )
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(readButton).toBeDisabled()

    act(() => release({ data: [] }))
    await waitFor(() => expect(readButton).toBeEnabled())
  })

  it("reviews no statement already recorded, asking for that one to be deleted first", async () => {
    lookup = () => ok({ data: [], statementId: "s1" })

    await readStatement()

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This statement is already recorded: Example Bank · 2026-11-15. Delete it below to read it again.",
    )
    expect(screen.queryByText("November 2026")).toBeNull()
    expect(screen.queryByRole("button", { name: RECORD })).toBeNull()
  })

  it("keeps a statement read after a continue was asked for, when the continue lands late", async () => {
    listed = [
      {
        id: "s1",
        kind: "BANK",
        issuer: "Late Bank",
        statementDate: "2026-11-15",
        currency: "SGD",
        createdAt: "2026-12-01T00:00:00Z",
        lines: 2,
        total: 25,
        months: ["2026-11"],
      },
    ]
    let land: (value: unknown) => void = () => undefined
    const late = continued
    continued = () =>
      new Promise((resolve) => {
        land = resolve
      }).then(() => late())
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StatementTab accounts={[]} />
      </SWRConfig>,
    )
    fireEvent.click(
      await screen.findByRole("button", { name: /Continue statement/ }),
    )
    const file = new File(["%PDF-"], "statement.pdf", {
      type: "application/pdf",
    })
    fireEvent.change(screen.getByLabelText(/card statement/i), {
      target: { files: [file] },
    })
    const readButton = screen.getByRole("button", { name: "Read statement" })
    await waitFor(() => expect(readButton).toBeEnabled())
    fireEvent.click(readButton)
    await screen.findByText("November 2026")

    await act(async () => {
      land(undefined)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(screen.getByTitle("Card statement")).toBeInTheDocument()
    expect(screen.queryByTitle("Bank statement")).toBeNull()
  })

  it("says why a recorded statement could not be continued", async () => {
    listed = [
      {
        id: "s1",
        issuer: "Example Bank",
        statementDate: "2026-11-15",
        currency: "SGD",
        createdAt: "2026-12-01T00:00:00Z",
        lines: 2,
        total: 25,
        months: ["2026-11"],
      },
    ]
    continued = () =>
      Promise.resolve({
        ok: false,
        status: 404,
        text: () =>
          Promise.resolve(JSON.stringify({ message: "Statement not found" })),
      })
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StatementTab accounts={[]} />
      </SWRConfig>,
    )

    fireEvent.click(
      await screen.findByRole("button", { name: /Continue statement/ }),
    )

    expect(await screen.findByText(/Statement not found/)).toBeInTheDocument()
    expect(screen.getByLabelText(/card statement/i)).toBeInTheDocument()
  })

  describe("opened on a recorded statement", () => {
    const recordedOne = {
      id: "s1",
      kind: "BANK",
      issuer: "Example Bank",
      statementDate: "2026-11-15",
      currency: "SGD",
      createdAt: "2026-12-01T00:00:00Z",
      lines: 2,
      total: 25,
      months: ["2026-11"],
    }
    const opens = (): number =>
      (global.fetch as jest.Mock).mock.calls.filter(
        ([url]) => url === "/api/independence/spend/statements/s1",
      ).length
    const renderOn = (): ReturnType<typeof render> =>
      render(
        <React.StrictMode>
          <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
            <StatementTab
              accounts={[]}
              initialStatement={{ id: "s1", kind: "BANK" }}
            />
          </SWRConfig>
        </React.StrictMode>,
      )

    it("opens on that statement's review, from its recorded lines, asking for it once", async () => {
      listed = [recordedOne]
      lookup = () => ok({ data: [asRecorded(), asRecorded(housing)] })
      const answer = (await continued()) as { json: () => Promise<object> }
      const lines = await answer.json()
      const account = { portfolioId: "p1", cashAssetId: "bank1" }
      continued = () => ok({ ...lines, account })
      renderOn()

      expect(
        await screen.findByLabelText("Category for MYSTERY 0001"),
      ).toHaveValue("Housing")
      expect(screen.getByTitle("Bank statement")).toBeInTheDocument()
      expect(screen.queryByLabelText(/card statement/i)).toBeNull()
      expect(opens()).toBe(1)
      const [, init] = (global.fetch as jest.Mock).mock.calls.find(
        ([url]) => url === "/api/independence/spend/statements/recorded",
      )
      expect(JSON.parse(init.body).statementId).toBe("s1")
    })

    it("says the statement is opened only once it has been, so a remount meanwhile is still given it", async () => {
      listed = [recordedOne]
      let answer: (value: unknown) => void = () => undefined
      const pending = continued
      continued = () =>
        new Promise((resolve) => {
          answer = resolve
        })
      const opened = jest.fn()
      render(
        <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
          <StatementTab
            accounts={[]}
            initialStatement={{ id: "s1", kind: "BANK" }}
            onInitialStatementOpened={opened}
          />
        </SWRConfig>,
      )

      await waitFor(() => expect(opens()).toBe(1))
      expect(opened).not.toHaveBeenCalled()

      await act(async () => answer(await pending()))
      await screen.findByRole("button", { name: /Back/ })
      expect(opened).toHaveBeenCalledTimes(1)
    })

    it("shows neither the drop zone nor the list while the statement opens", async () => {
      listed = [recordedOne]
      renderOn()

      expect(screen.queryByLabelText(/card statement/i)).toBeNull()
      expect(
        screen.queryByRole("button", { name: /Continue statement/ }),
      ).toBeNull()
      await screen.findByRole("button", { name: /Back/ })
    })

    it("goes back to the statement list, and does not open the statement again", async () => {
      listed = [recordedOne]
      renderOn()

      fireEvent.click(await screen.findByRole("button", { name: /Back/ }))

      expect(screen.getByLabelText(/card statement/i)).toBeInTheDocument()
      expect(
        await screen.findByRole("button", { name: /Continue statement/ }),
      ).toBeInTheDocument()
      expect(opens()).toBe(1)
    })

    it("says why the statement could not be opened, and shows the list", async () => {
      listed = [recordedOne]
      continued = () =>
        Promise.resolve({
          ok: false,
          status: 404,
          text: () =>
            Promise.resolve(JSON.stringify({ message: "Statement not found" })),
        })
      renderOn()

      expect(await screen.findByText(/Statement not found/)).toBeInTheDocument()
      expect(screen.getByLabelText(/card statement/i)).toBeInTheDocument()
      expect(
        await screen.findByRole("button", { name: /Continue statement/ }),
      ).toBeInTheDocument()
      expect(opens()).toBe(1)
    })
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

    fireEvent.click(screen.getByRole("button", { name: RECORD }))

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Recorded 3 new lines.",
    )
    const body = recordedBody()
    expect(body.statementId).toBeUndefined()
    expect(body.fileHash).toBe(mockFileHash)
    expect(body.kind).toBe("CARD")
    expect(body.currency).toBe("SGD")
    expect(body.lines).toContainEqual({
      lastFour: "1111",
      date: "2026-11-04",
      description: "MYSTERY 0001",
      amount: 15,
      merchantKey: "MYSTERY",
      categoryLabelId: "housing",
      categoryName: "Housing",
      ignored: false,
      confirmed: true,
      purpose: "SPEND",
    })
  })

  const group = (name: string): HTMLElement =>
    screen.getByRole("group", { name })
  describe("with a card's unbilled transactions", () => {
    it("offers a CSV for a card only", async () => {
      render(<StatementTab accounts={[]} />)
      expect(screen.getByLabelText(/card statement/i)).toHaveAttribute(
        "accept",
        expect.stringContaining(".csv"),
      )

      fireEvent.click(screen.getByRole("radio", { name: /bank/i }))

      const bank = await screen.findByLabelText(/bank statement/i)
      expect(bank).toHaveAttribute("accept", expect.stringContaining(".pdf"))
      expect(bank).not.toHaveAttribute(
        "accept",
        expect.stringContaining(".csv"),
      )
    })

    beforeEach(() => {
      read = () => ok({ ...proposal, unbilled: true })
    })

    it("names no bank, as any bank's file is read", () => {
      render(<StatementTab accounts={[]} />)

      expect(
        screen.getByText(/a CSV you download from your bank/),
      ).toBeVisible()
      expect(screen.queryByText(/DBS/)).toBeNull()
    })

    it("asks for the card and currency the file does not say before the review", async () => {
      read = () =>
        ok({
          ...proposal,
          unbilled: true,
          currency: null,
          cards: [{ ...proposal.cards[0], lastFour: null }],
        })
      await readStatement()

      const digits = await screen.findByLabelText("Last four digits")
      const go = screen.getByRole("button", { name: "Continue" })
      const currency = screen.getByLabelText("Currency")
      expect(currency).toHaveValue("SGD")
      expect(screen.queryByText("November 2026")).toBeNull()
      await within(currency).findByRole("option", { name: "NZD" })
      expect(within(currency).getAllByRole("option")).toHaveLength(2)
      fireEvent.change(currency, { target: { value: "NZD" } })
      fireEvent.change(digits, { target: { value: "12a" } })
      expect(go).toBeDisabled()
      fireEvent.change(digits, { target: { value: "1234" } })
      fireEvent.click(go)

      expect(await screen.findByText("November 2026")).toBeInTheDocument()
      expect(screen.queryByLabelText("Last four digits")).toBeNull()
      const [, asked] = (global.fetch as jest.Mock).mock.calls.find(
        ([url]) => url === "/api/independence/spend/statements/recorded",
      )
      expect(JSON.parse(asked.body).lines[0].lastFour).toBe("1234")
      fireEvent.click(
        screen.getByRole("button", { name: "Record transactions" }),
      )
      await screen.findByRole("status")
      expect(recordedBody().currency).toBe("NZD")
      expect(recordedBody().lines.map((l) => l.lastFour)).toEqual([
        "1234",
        "1234",
        "1234",
      ])
    })

    it("asks only for what is missing, and keeps the cards the file names", async () => {
      read = () =>
        ok({
          ...proposal,
          unbilled: true,
          cards: [proposal.cards[0], { ...proposal.cards[0], lastFour: null }],
        })
      await readStatement()

      const digits = await screen.findByLabelText("Last four digits")
      expect(screen.queryByLabelText("Currency")).toBeNull()
      fireEvent.change(digits, { target: { value: "1234" } })
      fireEvent.click(screen.getByRole("button", { name: "Continue" }))
      fireEvent.click(
        await screen.findByRole("button", { name: "Record transactions" }),
      )
      await screen.findByRole("status")
      expect(new Set(recordedBody().lines.map((l) => l.lastFour))).toEqual(
        new Set(["1111", "1234"]),
      )
    })

    it("records them as unbilled and says that placed lines count already", async () => {
      record = () =>
        ok({
          recorded: 3,
          updated: 0,
          skipped: 0,
          months: ["2026-11"],
          unconfirmed: 3,
          counted: true,
        })
      await readStatement()

      expect(await screen.findByText(/unbilled to/)).toBeInTheDocument()
      expect(
        screen.getByText(/counts once recorded, confirmed or not/),
      ).toBeInTheDocument()
      fireEvent.click(
        screen.getByRole("button", { name: "Record transactions" }),
      )

      expect(await screen.findByRole("status")).toHaveTextContent(
        "Recorded 3 new lines. 3 lines left to confirm: those in a category count already.",
      )
      expect(recordedBody().unbilled).toBe(true)
    })

    it("leaves out the lines a recorded statement has", async () => {
      const kept = asRecorded({ recorded: false, categoryName: null })
      lookup = () => ok({ data: [{ ...kept, billed: true }, kept, kept] })
      await readStatement()
      await screen.findByText("November 2026")

      expect(screen.queryByText("October 2026")).toBeNull()
      fireEvent.click(
        screen.getByRole("button", { name: "Record transactions" }),
      )
      await screen.findByRole("status")
      expect(recordedBody().lines).toHaveLength(2)
    })

    it("says so when a recorded statement has every line", async () => {
      const billed = { ...asRecorded({ recorded: false }), billed: true }
      lookup = () => ok({ data: [billed, billed, billed] })
      await readStatement()

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "there is nothing new to add",
      )
    })
  })

  describe("when a card does not come to its printed total", () => {
    const withCard = (check: object): StatementProposal => ({
      ...proposal,
      cards: [{ ...proposal.cards[0], ...check }],
    })
    const recordButton = (): HTMLElement =>
      screen.getByRole("button", { name: RECORD })
    const ignoreBox = (): HTMLElement =>
      screen.getByRole("checkbox", { name: /ignore the total check/i })

    beforeEach(() => {
      read = () => ok(withCard({ total: 61, read: 65.1, difference: 4.1 }))
    })

    it("says which card, what it read and what is printed, and holds recording back", async () => {
      await readStatement()

      const alert = await screen.findByRole("alert")
      expect(alert).toHaveTextContent(
        "Card ending 1111: read SGD 65.10, printed SGD 61.00 (SGD 4.10 too much)",
      )
      expect(recordButton()).toBeDisabled()
    })

    it("records once the user ignores the check", async () => {
      await readStatement()
      await screen.findByRole("alert")
      fireEvent.click(ignoreBox())

      expect(recordButton()).toBeEnabled()
      fireEvent.click(recordButton())
      await screen.findByRole("status")
      expect(recordedBody().lines).toHaveLength(3)
    })

    it("asks again for the next read", async () => {
      await readStatement()
      await screen.findByRole("alert")
      fireEvent.click(ignoreBox())
      fireEvent.click(screen.getByRole("button", { name: /Back/ }))
      await uploadAndRead("next.pdf")

      await screen.findByRole("alert")
      expect(ignoreBox()).not.toBeChecked()
      expect(recordButton()).toBeDisabled()
    })

    it.each([
      ["comes to its total", { total: 65.1, read: 65.1, difference: 0 }],
      [
        "prints no total to check",
        { total: null, read: null, difference: null },
      ],
    ])("asks nothing when the card %s", async (_, check) => {
      read = () => ok(withCard(check))
      await readStatement()
      await screen.findByText("November 2026")

      expect(
        screen.queryByRole("checkbox", { name: /ignore the total check/i }),
      ).toBeNull()
      expect(recordButton()).toBeEnabled()
    })
  })

  it("confirms a whole group in one click from its heading, without opening it", async () => {
    await readStatement()
    await screen.findByText("November 2026")
    const food = group("Food")
    expect(food).not.toHaveAttribute("open")

    const confirm = within(food).getByRole("button", {
      name: "Confirm 2 Food",
    })
    expect(confirm).toBeVisible()
    fireEvent.click(confirm)

    expect(confirm).toHaveTextContent("Confirmed")
    expect(food).not.toHaveAttribute("open")
  })

  it("confirms a group or a line with one button that says so and undoes it", async () => {
    await readStatement()
    await screen.findByText("November 2026")
    const heading = within(group("Food")).getByRole("button", {
      name: "Confirm 2 Food",
    })
    const lineButton = screen.getByRole("button", {
      name: "Confirm CAFE 0001 of 2026-11-02",
    })

    fireEvent.click(lineButton)
    expect(lineButton).toHaveAccessibleName(
      "Confirmed CAFE 0001 of 2026-11-02. Undo",
    )
    expect(heading).toHaveTextContent("Confirm 1")

    fireEvent.click(heading)
    expect(heading).toHaveTextContent("Confirmed")
    expect(
      screen.getByRole("button", {
        name: "Confirmed CAFE 0001 of 2026-10-14. Undo",
      }),
    ).toBeInTheDocument()

    fireEvent.click(heading)
    expect(heading).toHaveTextContent("Confirm 2")
    expect(lineButton).toHaveTextContent(/^Confirm$/)
  })

  it("confirms the only line of a category from its heading alone", async () => {
    read = () =>
      ok({
        ...proposal,
        cards: [{ ...proposal.cards[0], lines: [proposal.cards[0].lines[0]] }],
      })
    await readStatement()

    const food = await screen.findByRole("group", { name: "Food" })
    fireEvent.click(
      within(food).getByRole("button", { name: "Confirm 1 Food" }),
    )

    expect(within(food).getAllByRole("button", { hidden: true })).toHaveLength(
      1,
    )
    expect(screen.queryByText(/left to confirm/)).toBeNull()
  })

  it("confirms a line once the user chooses its category, and not when they take it out", async () => {
    await readStatement()
    await screen.findByText("November 2026")
    const choose = (value: string): boolean =>
      fireEvent.change(screen.getByLabelText("Category for MYSTERY 0001"), {
        target: { value },
      })

    choose("Housing")
    expect(
      within(group("Housing")).getByRole("button", {
        name: "Confirmed Housing. Undo",
      }),
    ).toBeInTheDocument()

    choose("")
    expect(within(group("Not placed")).queryByRole("button")).toBeNull()
    expect(screen.getByText(/3 lines left to confirm/)).toBeInTheDocument()
  })

  it("offers no confirming for unplaced or ignored lines", async () => {
    await readStatement()
    await screen.findByText("November 2026")
    fireEvent.click(screen.getByLabelText("Ignore CAFE 0001 of 2026-11-02"))

    for (const name of ["Not placed", "Ignored"]) {
      expect(within(group(name)).queryByLabelText(/^Confirm/)).toBeNull()
      expect(within(group(name)).queryByRole("button")).toBeNull()
    }
  })

  it("saves progress until every line is confirmed, saying how many are left, then records", async () => {
    await readStatement()
    await screen.findByText("November 2026")
    expect(
      screen.getByText(
        "3 lines left to confirm. This statement's spend counts once every line is confirmed and recorded.",
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Save progress" }),
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText("Category for MYSTERY 0001"), {
      target: { value: "Housing" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Confirm 2 Food" }))
    expect(screen.queryByText(/left to confirm/)).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Record statement" }))

    await screen.findByRole("status")
    expect(recordedBody().lines.map((l) => l.confirmed)).toEqual([
      true,
      true,
      true,
    ])
  })

  it("starts from the lines confirmed before", async () => {
    lookup = () =>
      ok({
        data: [
          asRecorded({ confirmed: true }),
          asRecorded(),
          asRecorded({ confirmed: true }),
        ],
      })
    await readStatement()
    await screen.findByText("November 2026")

    expect(group("Food")).toHaveTextContent("Confirm 1")
  })

  it.each([
    [
      { recorded: 3, updated: 0, months: [], unconfirmed: 2 },
      "Recorded 3 new lines. 2 lines left to confirm: its spend is not counted yet.",
    ],
    [
      { recorded: 0, updated: 0, months: [], unconfirmed: 1 },
      "Progress saved. 1 line left to confirm: its spend is not counted yet.",
    ],
    [
      { recorded: 0, updated: 0, months: ["2026-11"], unconfirmed: 0 },
      "Every line confirmed: its spend now counts.",
    ],
  ])("says what saving did to the count: %j", async (done, said) => {
    record = () => ok({ skipped: 0, ...done })
    await readStatement()
    await screen.findByText("November 2026")
    fireEvent.click(screen.getByRole("button", { name: RECORD }))

    expect(await screen.findByRole("status")).toHaveTextContent(said)
  })

  it("returns to the first screen once recorded, the file shown as recorded", async () => {
    await readStatement()
    await screen.findByText("November 2026")

    fireEvent.click(screen.getByRole("button", { name: RECORD }))

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Recorded 3 new lines.",
    )
    expect(screen.queryByText("November 2026")).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: RECORD })).toBeNull()
    expect(
      await screen.findByRole("heading", { name: "Recorded statements" }),
    ).toBeInTheDocument()
    expect(screen.getByText("statement.pdf")).toHaveClass("line-through")
    expect(screen.getByText("Recorded")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Read statement" }),
    ).toBeDisabled()

    const next = new File(["%PDF-"], "next.pdf", { type: "application/pdf" })
    fireEvent.change(screen.getByLabelText(/card statement/i), {
      target: { files: [next] },
    })
    const name = await screen.findByText("next.pdf")
    expect(name).not.toHaveClass("line-through")
    expect(screen.queryByText("Recorded")).toBeNull()
    expect(
      await screen.findByRole("button", { name: "Read statement" }),
    ).toBeEnabled()
  })

  it("says how many lines changed category", async () => {
    record = () =>
      ok({
        recorded: 0,
        updated: 1,
        skipped: 2,
        months: ["2026-11"],
        unconfirmed: 0,
      })
    await readStatement()
    await screen.findByText("November 2026")
    fireEvent.click(screen.getByRole("button", { name: RECORD }))

    expect(
      await screen.findByText("1 line changed category."),
    ).toBeInTheDocument()
  })

  it("says what recording did in a few words, unchanged lines unsaid", async () => {
    record = () =>
      ok({
        recorded: 1,
        updated: 2,
        skipped: 4,
        months: ["2026-11"],
        unconfirmed: 0,
      })
    await readStatement()
    await screen.findByText("November 2026")
    fireEvent.click(screen.getByRole("button", { name: RECORD }))
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Recorded 1 new line, 2 lines changed category.",
    )
  })

  it("says it is up to date when every line is recorded as shown", async () => {
    record = () =>
      ok({ recorded: 0, updated: 0, skipped: 3, months: [], unconfirmed: 0 })
    read = () =>
      ok({
        ...proposal,
        cards: [
          {
            ...proposal.cards[0],
            lines: [
              ...proposal.cards[0].lines,
              { ...line("2026-11-05", "BAKERY", 0, "Food"), amount: null },
            ],
          },
        ],
      })
    await readStatement()
    await screen.findByText("November 2026")
    fireEvent.click(screen.getByRole("button", { name: RECORD }))
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Up to date: every line is recorded as shown; 1 line without a date or amount left out.",
    )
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

    fireEvent.click(screen.getByRole("button", { name: RECORD }))

    expect(
      await screen.findByText(/Spend is recorded in NZD/),
    ).toBeInTheDocument()
  })
})
