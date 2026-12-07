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
import type { StatementProposal } from "types/independence"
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
let categoriesFail = false
let sheetCurrency = "SGD"

beforeEach(() => {
  read = () => ok(proposal)
  sheetCurrency = "SGD"
  categoriesFail = false
  global.fetch = jest.fn().mockImplementation((url: string) => {
    if (url === "/api/independence/categories")
      return categoriesFail
        ? Promise.resolve({
            ok: false,
            status: 500,
            json: () => Promise.resolve({}),
          })
        : ok({ data: categories })
    if (url === "/api/agent/statement") return read()
    const month = /spend\/(\d{4}-\d{2})\/sheet$/.exec(url)?.[1]
    if (month)
      return ok(
        makeSpendSheet({
          month,
          currency: sheetCurrency,
          rows: [
            makeSpendSheetRow({
              categoryLabelId: "food",
              categoryName: "Food",
              actual: month === "2026-11" ? 30 : null,
            }),
          ],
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
    ])
  })

  it("sets each month's spend typed against the spend read, and proposes the difference", async () => {
    await readStatement()

    const november = await screen.findByRole("region", {
      name: "November 2026",
    })
    const food = within(november).getByRole("row", { name: /Food/ })
    expect(food).toHaveTextContent("SGD 30.00")
    expect(food).toHaveTextContent("SGD 40.00")
    expect(food).toHaveTextContent("+SGD 10.00")
    expect(november).toHaveTextContent("Lines dated 2–4 Nov")
    expect(november).toHaveTextContent("Not placed: SGD 15.00")
    const october = screen.getByRole("region", { name: "October 2026" })
    expect(
      within(october).getByRole("row", { name: /Food/ }),
    ).toHaveTextContent("+SGD 10.10")
  })

  it("moves a merchant's spend into the category the user picks", async () => {
    await readStatement()
    await screen.findByText("November 2026")

    fireEvent.change(screen.getByLabelText("Category for MYSTERY"), {
      target: { value: "Transport" },
    })

    const november = screen.getByRole("region", { name: "November 2026" })
    expect(
      within(november).getByRole("row", { name: /Transport/ }),
    ).toHaveTextContent("+SGD 15.00")
    expect(november).not.toHaveTextContent("Not placed")
  })

  it("says nothing is saved yet", async () => {
    await readStatement()

    expect(await screen.findByText(/Nothing is saved/)).toBeInTheDocument()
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

  it("shows each merchant's key beside its name, so two of one name can be told apart", async () => {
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

    const merchants = await screen.findByRole("region", { name: "Merchants" })
    expect(merchants).toHaveTextContent("RIDE TRIP")
    expect(merchants).toHaveTextContent("RIDE EATS")
  })
})
